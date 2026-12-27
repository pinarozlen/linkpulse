import { AppError } from '../errors.ts';
import { generateCode, isCode } from './code.ts';
import type { Link, LinkRepository } from './repository.ts';
import { normalizeUrl } from './url.ts';

const MAX_CODE_ATTEMPTS = 5;

export interface LinkService {
  create(url: string): Promise<Link & { shortUrl: string }>;
  /** Returns the URL to redirect to. */
  resolve(code: string): Promise<string>;
}

export function createLinkService(repository: LinkRepository, publicBaseUrl: string): LinkService {
  return {
    async create(url) {
      const normalizedUrl = normalizeUrl(url, publicBaseUrl);
      for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
        const link = await repository.insert(generateCode(), normalizedUrl);
        if (link) {
          return { ...link, shortUrl: `${publicBaseUrl}/${link.code}` };
        }
      }
      throw new Error(`No unused code found in ${MAX_CODE_ATTEMPTS} attempts`);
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
