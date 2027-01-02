import { Validator } from '@seriousme/openapi-schema-validator';
import type { FastifyServerOptions } from 'fastify';
import pg from 'pg';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { createTestPool, testDatabaseUrl, truncateLinks } from './database.ts';
import { createSchemaCompiler, listOperations, loadContract } from './openapi.ts';

// Records routes as the app registers them, so that undocumented ones can be found.
const appRoutes = vi.hoisted(() => new Set<string>());
vi.mock(import('fastify'), async (importOriginal) => {
  const original = await importOriginal();
  const fastify = ((options?: FastifyServerOptions) => {
    const app = original.default(options);
    app.addHook('onRoute', ({ method, url }) => {
      for (const name of [method].flat()) {
        appRoutes.add(`${name} ${url.replace(/:(\w+)/g, '{$1}')}`);
      }
    });
    return app;
  }) as typeof original.default;
  return { ...original, default: fastify };
});

const contract = loadContract();
const operations = listOperations(contract);
const compile = createSchemaCompiler(contract);

it('is a valid OpenAPI 3.1 document', async () => {
  const result = await new Validator().validate({ ...structuredClone(contract) });
  expect(result.errors ?? []).toEqual([]);
  expect(result.valid).toBe(true);
  expect(contract.openapi).toMatch(/^3\.1\./);
});

it('describes every operation and response of the API', () => {
  const described = operations.map(({ method, path, operationId, responses }) => [
    `${method} ${path}`,
    operationId,
    Object.keys(responses),
  ]);
  expect(described).toEqual([
    ['POST /api/links', 'createLink', ['201', '400', '413', '415', '500']],
    ['GET /healthz', 'getHealth', ['200', '503']],
    ['GET /{code}', 'followLink', ['302', '404', '500']],
  ]);
});

const bodies = operations.flatMap(({ operationId, requestBody, responses }) =>
  Object.entries({ request: requestBody, ...responses }).flatMap(([name, body]) =>
    Object.entries(body?.content ?? {}).map(([contentType, media]) => ({
      name: `${operationId} ${name} ${contentType}`,
      media,
    })),
  ),
);

it.each(bodies)('has examples that match the schema: $name', ({ media }) => {
  const validate = compile(media.schema);
  const examples = Object.values(media.examples ?? {});
  expect(examples).not.toHaveLength(0);
  for (const { value } of examples) {
    validate(value);
    expect(validate.errors ?? []).toEqual([]);
  }
});

it.each(bodies)('does not allow undocumented fields: $name', ({ media }) => {
  const validate = compile(media.schema);
  for (const { value } of Object.values(media.examples ?? {})) {
    expect(validate({ ...(value as object), undocumented: true })).toBe(false);
  }
});

describe('the app', () => {
  const config = loadConfig({
    DATABASE_URL: testDatabaseUrl(),
    PUBLIC_BASE_URL: 'http://localhost:3000',
  });
  const pool = createTestPool();
  const unreachablePool = new pg.Pool({ connectionString: 'postgres://u:p@127.0.0.1:1/none' });
  const app = buildApp({ config, pool });
  const appWithoutDatabase = buildApp({ config, pool: unreachablePool });

  beforeEach(() => truncateLinks(pool));
  afterAll(async () => {
    await app.close();
    await appWithoutDatabase.close();
    await pool.end();
    await unreachablePool.end();
  });

  const createLink = (body: unknown, target = app, contentType = 'application/json') =>
    target.inject({
      method: 'POST',
      url: '/api/links',
      headers: { 'content-type': contentType },
      payload: JSON.stringify(body),
    });

  type Response = Awaited<ReturnType<typeof createLink>>;

  /** One or more ways to produce each documented response. */
  const scenarios: Record<string, () => Promise<Response[]>> = {
    'createLink 201': async () => [await createLink({ url: 'https://example.com/a?x=1' })],
    'createLink 400': async () => [
      await createLink({}),
      await createLink({ url: 'javascript:alert(1)' }),
    ],
    'createLink 413': async () => [await createLink({ url: 'a'.repeat(9000) })],
    'createLink 415': async () => [await createLink({ url: 'google.com' }, app, 'text/plain')],
    'createLink 500': async () => [await createLink({ url: 'google.com' }, appWithoutDatabase)],
    'getHealth 200': async () => [await app.inject('/healthz')],
    'getHealth 503': async () => [await appWithoutDatabase.inject('/healthz')],
    'followLink 302': async () => {
      const created = await createLink({ url: 'google.com' });
      return [await app.inject(`/${created.json().code}`)];
    },
    'followLink 404': async () => [
      await app.inject('/unknown'),
      await app.inject('/malformed-code'),
    ],
    'followLink 500': async () => [await appWithoutDatabase.inject('/aZ3kP9x')],
  };

  const documentedResponses = operations.flatMap(({ operationId, responses }) =>
    Object.entries(responses).map(([status, documented]) => ({
      name: `${operationId} ${status}`,
      status: Number(status),
      documented,
    })),
  );

  it('has exactly the documented routes', () => {
    // Fastify adds a HEAD route to every GET route.
    const routes = [...appRoutes].filter((route) => !route.startsWith('HEAD '));
    expect(routes.sort()).toEqual(operations.map(({ method, path }) => `${method} ${path}`).sort());
  });

  it('has a scenario for every documented response', () => {
    expect(Object.keys(scenarios).sort()).toEqual(
      documentedResponses.map(({ name }) => name).sort(),
    );
  });

  it.each(documentedResponses)(
    'returns $name as documented',
    async ({ name, status, documented }) => {
      const responses = (await scenarios[name]?.()) ?? [];
      expect(responses).not.toHaveLength(0);

      for (const response of responses) {
        expect(response.statusCode).toBe(status);

        for (const [header, { required, schema }] of Object.entries(documented.headers ?? {})) {
          const value = response.headers[header.toLowerCase()];
          if (required || value !== undefined) {
            const validate = compile(schema);
            validate(value);
            expect(validate.errors ?? [], header).toEqual([]);
          }
        }

        if (!documented.content) {
          expect(response.body).toBe('');
          continue;
        }
        const contentType = String(response.headers['content-type']).split(';')[0] ?? '';
        const media = documented.content[contentType];
        expect(Object.keys(documented.content)).toContain(contentType);
        const validate = compile(media?.schema ?? {});
        validate(response.json());
        expect(validate.errors ?? []).toEqual([]);
      }
    },
  );

  const createLinkMedia = operations.find(({ operationId }) => operationId === 'createLink')
    ?.requestBody?.content?.['application/json'];

  it.each(Object.entries(createLinkMedia?.examples ?? {}))(
    'accepts the request example %s',
    async (_name, { value }) => {
      expect((await createLink(value)).statusCode).toBe(201);
    },
  );

  it.each([
    ['missing url', {}],
    ['number as url', { url: 5 }],
    ['undocumented field', { url: 'https://example.com/', alias: 'x' }],
    ['empty url', { url: '' }],
    ['over-length url', { url: 'https://example.com/'.padEnd(2049, 'a') }],
    ['null', null],
    ['array', []],
    ['string', 'https://example.com/'],
  ])('rejects what the request schema rejects: %s', async (_name, body) => {
    expect(compile(createLinkMedia?.schema ?? {})(body)).toBe(false);
    expect((await createLink(body)).statusCode).toBe(400);
  });
});
