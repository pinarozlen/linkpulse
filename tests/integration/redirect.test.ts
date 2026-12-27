import { afterAll, beforeEach, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { createTestPool, testDatabaseUrl, truncateLinks } from './database.ts';

const pool = createTestPool();
const config = loadConfig({
  DATABASE_URL: testDatabaseUrl(),
  PUBLIC_BASE_URL: 'https://lnk.example',
  CREATE_RATE_LIMIT_PER_MINUTE: '1000',
});
const app = buildApp({ config, pool });

beforeEach(() => truncateLinks(pool));
afterAll(async () => {
  await app.close();
  await pool.end();
});

it('redirects every created link to its URL', async () => {
  const url = 'https://example.com/a%20b/%C3%A9?x=1&y=%2F#top';
  for (let i = 0; i < 2; i++) {
    const created = await app.inject({ method: 'POST', url: '/api/links', payload: { url } });
    const response = await app.inject(new URL(created.json().shortUrl).pathname);
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(url);
    expect(response.headers['cache-control']).toBe('no-store');
  }
});

it('shortens and redirects an address typed without https', async () => {
  const created = await app.inject({
    method: 'POST',
    url: '/api/links',
    payload: { url: 'google.com' },
  });
  expect(created.statusCode).toBe(201);
  const response = await app.inject(new URL(created.json().shortUrl).pathname);
  expect(response.statusCode).toBe(302);
  expect(response.headers.location).toBe('https://google.com/');
});

it('treats codes as case-sensitive', async () => {
  await pool.query("INSERT INTO links (code, url) VALUES ('abcdefg', 'https://example.com/')");
  expect((await app.inject('/abcdefg')).statusCode).toBe(302);
  expect((await app.inject('/ABCDEFG')).statusCode).toBe(404);
});

it.each(['/unknown', '/short', '/toolong1', '/abc-123', '/abcdef%00', '/favicon.ico', '/'])(
  'returns 404 for %s',
  async (path) => {
    const response = await app.inject(path);
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  },
);

it('does not shadow the health check', async () => {
  expect((await app.inject('/healthz')).json()).toEqual({ status: 'ok' });
});
