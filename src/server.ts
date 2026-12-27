import { buildApp } from './app.ts';
import { type Config, loadConfig } from './config.ts';
import { createPool } from './db.ts';

function loadConfigOrExit(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

const config = loadConfigOrExit();
const pool = createPool(config.databaseUrl);
const app = buildApp({ config, pool, logStream: process.stdout });

// Without a listener, a dropped idle connection would crash the process.
pool.on('error', (error) => app.log.error({ err: error }, 'Idle database connection failed'));

async function shutDown(signal: string): Promise<void> {
  app.log.info({ signal }, 'Shutting down');
  await app.close();
  await pool.end();
}

process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);

await app.listen({ host: '0.0.0.0', port: config.port });
