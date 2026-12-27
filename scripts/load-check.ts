/**
 * Measures redirect latency at a steady request rate with 10,000 stored links.
 * Uses the test database, so do not run it at the same time as the tests.
 */
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { generateCode } from '../src/links/code.ts';
import {
  createTestDatabase,
  createTestPool,
  migrate,
  testDatabaseUrl,
  truncateLinks,
} from '../tests/integration/database.ts';

const LINKS = 10_000;
const REQUESTS_PER_SECOND = 50;
const SECONDS = 30;
const P95_LIMIT_MS = 50;

await createTestDatabase();
await migrate('up');
const pool = createTestPool();
await truncateLinks(pool);

const codes = Array.from({ length: LINKS }, generateCode);
await pool.query(
  "INSERT INTO links (code, url) SELECT code, 'https://example.com/' || code FROM unnest($1::text[]) AS code",
  [codes],
);

const app = buildApp({
  config: loadConfig({
    DATABASE_URL: testDatabaseUrl(),
    PUBLIC_BASE_URL: 'http://localhost:3000',
  }),
  pool,
  // Serialize logs as the real server does, without printing them.
  logStream: { write: () => {} },
});
const address = await app.listen({ host: '127.0.0.1', port: 0 });

async function timeRedirect(): Promise<number> {
  const code = codes[Math.floor(Math.random() * codes.length)];
  const start = performance.now();
  const response = await fetch(`${address}/${code}`, { redirect: 'manual' });
  await response.arrayBuffer();
  const elapsed = performance.now() - start;
  if (response.headers.get('location') !== `https://example.com/${code}`) {
    throw new Error(`Unexpected response ${response.status} for ${code}`);
  }
  return elapsed;
}

// Requests start on schedule even if earlier ones are slow, so queueing is not hidden.
const pending: Promise<number>[] = [];
const total = REQUESTS_PER_SECOND * SECONDS;
const start = performance.now();
while (pending.length < total) {
  const due = start + (pending.length * 1000) / REQUESTS_PER_SECOND;
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, due - performance.now())));
  pending.push(timeRedirect());
}
const latencies = (await Promise.all(pending)).sort((a, b) => a - b);
const actualRate = total / ((performance.now() - start) / 1000);

await app.close();
await truncateLinks(pool);
await pool.end();

const percentile = (p: number) => latencies[Math.ceil(latencies.length * p) - 1] ?? Number.NaN;
const p95 = percentile(0.95);
console.log(
  `${total} redirects over ${LINKS} links at ${actualRate.toFixed(1)}/s: ` +
    `p50 ${percentile(0.5).toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${percentile(1).toFixed(1)} ms`,
);
if (!(p95 < P95_LIMIT_MS)) {
  console.error(`p95 is not under ${P95_LIMIT_MS} ms`);
  process.exitCode = 1;
}
