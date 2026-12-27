import { afterAll, beforeEach, expect, it } from 'vitest';
import { createTestPool, migrate, truncateLinks } from './database.ts';

const pool = createTestPool();
const insert = 'INSERT INTO links (code, url) VALUES ($1, $2) RETURNING *';

beforeEach(() => truncateLinks(pool));
afterAll(() => pool.end());

it('stores an active link with a creation time', async () => {
  const { rows } = await pool.query(insert, ['aZ3kP9x', 'https://example.com/']);
  expect(rows[0]).toEqual({
    code: 'aZ3kP9x',
    url: 'https://example.com/',
    created_at: expect.any(Date),
    disabled_at: null,
  });
});

it('treats codes as case-sensitive and unique', async () => {
  await pool.query(insert, ['aaaaaaa', 'https://example.com/']);
  await pool.query(insert, ['AAAAAAA', 'https://example.com/']);
  await expect(pool.query(insert, ['aaaaaaa', 'https://other.example/'])).rejects.toMatchObject({
    code: '23505',
  });
});

it.each(['short', 'toolong1', 'abc-123', 'abcdef\n'])('rejects malformed code %j', async (code) => {
  await expect(pool.query(insert, [code, 'https://example.com/'])).rejects.toMatchObject({
    code: '23514',
  });
});

it('limits URLs to 2048 characters', async () => {
  const url = 'https://example.com/'.padEnd(2048, 'a');
  await pool.query(insert, ['aaaaaaa', url]);
  await expect(pool.query(insert, ['bbbbbbb', `${url}a`])).rejects.toMatchObject({ code: '23514' });
});

it('rolls back and reapplies cleanly', async () => {
  await migrate('down');
  const { rows } = await pool.query("SELECT to_regclass('links') AS links");
  await migrate('up');
  expect(rows[0].links).toBeNull();
  await pool.query(insert, ['aZ3kP9x', 'https://example.com/']);
});
