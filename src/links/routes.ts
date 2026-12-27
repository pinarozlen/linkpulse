import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../errors.ts';
import type { LinkService } from './service.ts';

const createLinkBody = z.strictObject({ url: z.string() });

export function registerLinkRoutes(app: FastifyInstance, service: LinkService): void {
  app.post('/api/links', async (request, reply) => {
    const body = createLinkBody.safeParse(request.body);
    if (!body.success) {
      throw new AppError('INVALID_REQUEST', 'Body must be a JSON object with only a "url" string');
    }
    const { code, shortUrl, url, createdAt } = await service.create(body.data.url);
    return reply.code(201).send({ code, shortUrl, url, createdAt });
  });

  app.get<{ Params: { code: string } }>('/:code', async (request, reply) => {
    const url = await service.resolve(request.params.code);
    // A cached redirect would outlive a reset of the local database.
    return reply.header('cache-control', 'no-store').redirect(url, 302);
  });
}
