import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { Config } from './config.ts';
import { AppError, handleError, handleNotFound } from './errors.ts';

const BODY_LIMIT_BYTES = 8 * 1024;

export interface AppDependencies {
  config: Config;
  pool: pg.Pool;
  /** Where to write JSON logs. Logging is off when omitted. */
  logStream?: { write(line: string): void };
}

export function buildApp({ config, pool, logStream }: AppDependencies): FastifyInstance {
  const app = Fastify({
    bodyLimit: BODY_LIMIT_BYTES,
    trustProxy: config.trustProxy.length > 0 ? config.trustProxy : false,
    logger: logStream
      ? {
          stream: logStream,
          serializers: {
            // Fastify's default serializer includes the client IP.
            req: (request: FastifyRequest) => ({ method: request.method, url: request.url }),
          },
        }
      : false,
    // Undecodable paths such as "/%" cannot match a link.
    frameworkErrors: (_error, request, reply) => {
      handleNotFound(request, reply);
    },
  });

  app.setErrorHandler(handleError);
  app.setNotFoundHandler(handleNotFound);

  app.get('/healthz', async (request) => {
    try {
      await pool.query('SELECT 1');
    } catch (error) {
      request.log.error({ err: error }, 'Health check failed');
      throw new AppError('UNAVAILABLE', 'Service is unavailable');
    }
    return { status: 'ok' };
  });

  return app;
}
