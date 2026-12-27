import { runner } from 'node-pg-migrate';
import pg from 'pg';

const TEST_DATABASE = 'linkpulse_test';

/** Tests truncate tables, so they must never run against another database. */
export function assertTestDatabase(url: string | undefined): string {
  if (!url) {
    throw new Error('TEST_DATABASE_URL is not set');
  }
  if (new URL(url).pathname !== `/${TEST_DATABASE}`) {
    throw new Error(`Refusing to run: tests only use the ${TEST_DATABASE} database`);
  }
  return url;
}

export function testDatabaseUrl(): string {
  return assertTestDatabase(process.env.TEST_DATABASE_URL);
}

export function createTestPool(): pg.Pool {
  return new pg.Pool({ connectionString: testDatabaseUrl() });
}

export async function truncateLinks(pool: pg.Pool): Promise<void> {
  await pool.query('TRUNCATE links');
}

export async function migrate(
  direction: 'up' | 'down',
  count = Number.POSITIVE_INFINITY,
): Promise<void> {
  await runner({
    databaseUrl: testDatabaseUrl(),
    dir: 'migrations',
    migrationsTable: 'pgmigrations',
    direction,
    count,
    log: () => {},
  });
}

export async function createTestDatabase(): Promise<void> {
  const adminUrl = new URL(testDatabaseUrl());
  adminUrl.pathname = '/postgres';
  const client = new pg.Client({ connectionString: adminUrl.href });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      TEST_DATABASE,
    ]);
    if (rowCount === 0) {
      await client.query(`CREATE DATABASE ${TEST_DATABASE}`);
    }
  } finally {
    await client.end();
  }
}
