import { AppError } from '../errors.ts';
import { generateCode, isCode } from './code.ts';
import type { Link, LinkRepository } from './repository.ts';
import { normalizeUrl } from './url.ts';

export interface LinkService {
  create(url: string): Promise<Link & { shortUrl: string }>;
  /** Returns the URL to redirect to. */
  resolve(code: string): Promise<string>;
}

export function createLinkService(repository: LinkRepository, publicBaseUrl: string): LinkService {
  return {
    async create(url) {
      const link = await repository.insert(generateCode(), normalizeUrl(url, publicBaseUrl));
      return { ...link, shortUrl: `${publicBaseUrl}/${link.code}` };
    },

    async resolve(code) {
      const link = isCode(code) ? await repository.findByCode(code) : null;
      if (!link) {
        throw new AppError('NOT_FOUND', 'Not found');
      }
      return link.url;
    },
  };
}
