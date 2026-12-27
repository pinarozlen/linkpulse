import { AppError } from '../errors.ts';

const MAX_URL_LENGTH = 2048;

function hostOf(url: URL): string {
  // "example.com." and "example.com" are the same host.
  return url.hostname.replace(/\.$/, '');
}

/** Validates a submitted URL and returns its normalized form. */
export function normalizeUrl(input: string, publicBaseUrl: string): string {
  const url = input.length <= MAX_URL_LENGTH ? URL.parse(input) : null;
  if (input.length > MAX_URL_LENGTH || (url && url.href.length > MAX_URL_LENGTH)) {
    throw new AppError('INVALID_URL', `url must be at most ${MAX_URL_LENGTH} characters`);
  }
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    throw new AppError('INVALID_URL', 'url must be an absolute http or https URL');
  }
  if (url.username || url.password) {
    throw new AppError('INVALID_URL', 'url must not contain credentials');
  }
  // Ports are ignored so that http and https variants cannot form a redirect loop.
  if (hostOf(url) === hostOf(new URL(publicBaseUrl))) {
    throw new AppError('INVALID_URL', 'url must not point to this service');
  }
  return url.href;
}
