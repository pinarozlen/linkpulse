import { Validator } from '@seriousme/openapi-schema-validator';
import { expect, it } from 'vitest';
import { createSchemaCompiler, listOperations, loadContract } from './openapi.ts';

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
