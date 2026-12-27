import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { generateCode } from '../../src/links/code.ts';
import { createTestPool, testDatabaseUrl, truncateLinks } from './database.ts';

// Real codes by default; tests can force a collision.
vi.mock(import('../../src/links/code.ts'), async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, generateCode: vi.fn(original.generateCode) };
});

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

const post = (payload: string | object, contentType = 'application/json') =>
  app.inject({
    method: 'POST',
    url: '/api/links',
    headers: { 'content-type': contentType },
    payload,
  });

async function storedLinks() {
  const { rows } = await pool.query('SELECT code, url, created_at FROM links');
  return rows;
}

it('creates and stores a short link', async () => {
  const response = await post({ url: 'HTTPS://Example.com/a?x=1' });
  expect(response.statusCode).toBe(201);
  const body = response.json();
  expect(body).toEqual({
    code: expect.stringMatching(/^[0-9A-Za-z]{7}$/),
    shortUrl: `https://lnk.example/${body.code}`,
    url: 'https://example.com/a?x=1',
    createdAt: expect.any(String),
  });
  expect(await storedLinks()).toEqual([
    { code: body.code, url: body.url, created_at: new Date(body.createdAt) },
  ]);
});

it('gives the same URL a new code each time', async () => {
  const first = await post({ url: 'https://example.com/' });
  const second = await post({ url: 'https://example.com/' });
  expect(first.json().code).not.toBe(second.json().code);
  expect(await storedLinks()).toHaveLength(2);
});

it.each([
  'javascript:alert(1)',
  'data:text/html,hi',
  'ftp://example.com/',
  '/relative',
  'https://user:pass@example.com/',
  'https://lnk.example/abc',
  'https://example.com/'.padEnd(2049, 'a'),
])('rejects invalid URL %s', async (url) => {
  const response = await post({ url });
  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual({
    error: { code: 'INVALID_URL', message: expect.any(String) },
  });
  expect(await storedLinks()).toEqual([]);
});

it.each([
  ['malformed JSON', '{"url":', 'application/json', 400, 'INVALID_REQUEST'],
  ['empty body', '', 'application/json', 400, 'INVALID_REQUEST'],
  ['non-object body', '"https://example.com/"', 'application/json', 400, 'INVALID_REQUEST'],
  ['missing url', '{}', 'application/json', 400, 'INVALID_REQUEST'],
  ['non-string url', '{"url":5}', 'application/json', 400, 'INVALID_REQUEST'],
  [
    'unknown field',
    '{"url":"https://example.com/","alias":"x"}',
    'application/json',
    400,
    'INVALID_REQUEST',
  ],
  ['plain text', '{"url":"https://example.com/"}', 'text/plain', 415, 'UNSUPPORTED_MEDIA_TYPE'],
  ['form data', 'url=x', 'application/x-www-form-urlencoded', 415, 'UNSUPPORTED_MEDIA_TYPE'],
  [
    'oversized body',
    JSON.stringify({ url: 'a'.repeat(9000) }),
    'application/json',
    413,
    'PAYLOAD_TOO_LARGE',
  ],
])('rejects %s', async (_name, payload, contentType, status, code) => {
  const response = await post(payload, contentType);
  expect(response.statusCode).toBe(status);
  expect(response.json()).toEqual({ error: { code, message: expect.any(String) } });
  expect(await storedLinks()).toEqual([]);
});

it('retries a code collision without changing the existing link', async () => {
  await pool.query("INSERT INTO links (code, url) VALUES ('taken00', 'https://taken.example/')");
  vi.mocked(generateCode).mockReturnValueOnce('taken00');
  const response = await post({ url: 'https://example.com/' });
  expect(response.statusCode).toBe(201);
  expect(response.json().code).not.toBe('taken00');
  const links = await storedLinks();
  expect(links).toHaveLength(2);
  expect(links).toContainEqual(
    expect.objectContaining({ code: 'taken00', url: 'https://taken.example/' }),
  );
});

it('returns a generic 500 after five collisions', async () => {
  await pool.query("INSERT INTO links (code, url) VALUES ('taken00', 'https://taken.example/')");
  for (let i = 0; i < 5; i++) {
    vi.mocked(generateCode).mockReturnValueOnce('taken00');
  }
  const response = await post({ url: 'https://example.com/' });
  expect(response.statusCode).toBe(500);
  expect(response.json()).toEqual({
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
  expect(await storedLinks()).toHaveLength(1);
});
