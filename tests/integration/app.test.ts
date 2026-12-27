import pg from 'pg';
import { afterAll, afterEach, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { createTestPool, testDatabaseUrl } from './database.ts';

const config = loadConfig({
  DATABASE_URL: testDatabaseUrl(),
  PUBLIC_BASE_URL: 'http://localhost:3000',
});
const pool = createTestPool();
const unreachablePool = new pg.Pool({ connectionString: 'postgres://u:p@127.0.0.1:1/none' });

let logs = '';
const logStream = {
  write(line: string) {
    logs += line;
  },
};
let app: ReturnType<typeof buildApp>;

afterEach(async () => {
  await app.close();
  logs = '';
});
afterAll(async () => {
  await pool.end();
  await unreachablePool.end();
});

it('reports healthy when the database is reachable', async () => {
  app = buildApp({ config, pool });
  const response = await app.inject('/healthz');
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: 'ok' });
});

it('reports unavailable when the database is down', async () => {
  app = buildApp({ config, pool: unreachablePool });
  const response = await app.inject('/healthz');
  expect(response.statusCode).toBe(503);
  expect(response.json()).toEqual({
    error: { code: 'UNAVAILABLE', message: 'Service is unavailable' },
  });
});

it.each(['/no/such/route', '/%', '/%zz'])('returns the shared 404 error for %s', async (url) => {
  app = buildApp({ config, pool });
  const response = await app.inject(url);
  expect(response.statusCode).toBe(404);
  expect(response.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
});

it('hides internal details of unexpected errors but logs them', async () => {
  app = buildApp({ config, pool, logStream });
  app.get('/test/boom', () => {
    throw new Error('secret detail');
  });
  const response = await app.inject('/test/boom');
  expect(response.statusCode).toBe(500);
  expect(response.json()).toEqual({
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
  expect(logs).toContain('secret detail');
});

it('does not log client IPs', async () => {
  app = buildApp({ config, pool, logStream });
  await app.inject({
    url: '/healthz',
    remoteAddress: '203.0.113.7',
    headers: { 'x-forwarded-for': '198.51.100.9' },
  });
  expect(logs).toContain('/healthz');
  expect(logs).not.toContain('203.0.113.7');
  expect(logs).not.toContain('198.51.100.9');
});
