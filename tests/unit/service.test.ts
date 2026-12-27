import { beforeEach, expect, it, vi } from 'vitest';
import { generateCode } from '../../src/links/code.ts';
import type { Link, LinkRepository } from '../../src/links/repository.ts';
import { createLinkService } from '../../src/links/service.ts';

vi.mock(import('../../src/links/code.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  generateCode: vi.fn(),
}));

function createFakeRepository(takenCodes: string[]): LinkRepository {
  const links = new Map<string, Link>(
    takenCodes.map((code) => [
      code,
      { code, url: 'https://taken.example/', createdAt: new Date() },
    ]),
  );
  return {
    async insert(code, url) {
      if (links.has(code)) {
        return null;
      }
      const link = { code, url, createdAt: new Date() };
      links.set(code, link);
      return link;
    },
    async findByCode(code) {
      return links.get(code) ?? null;
    },
  };
}

function nextCodes(...codes: string[]) {
  for (const code of codes) {
    vi.mocked(generateCode).mockReturnValueOnce(code);
  }
}

beforeEach(() => {
  vi.mocked(generateCode).mockReset();
});

it('succeeds on the fifth attempt after four collisions', async () => {
  const service = createLinkService(createFakeRepository(['taken00']), 'https://lnk.example');
  nextCodes('taken00', 'taken00', 'taken00', 'taken00', 'free000');
  expect((await service.create('https://example.com/')).code).toBe('free000');
});

it('gives up after five collisions', async () => {
  const service = createLinkService(createFakeRepository(['taken00']), 'https://lnk.example');
  nextCodes('taken00', 'taken00', 'taken00', 'taken00', 'taken00', 'free000');
  await expect(service.create('https://example.com/')).rejects.toThrow('unused code');
  await expect(service.resolve('free000')).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

it('does not retry other database errors', async () => {
  const repository = createFakeRepository([]);
  const insert = vi.spyOn(repository, 'insert').mockRejectedValueOnce(new Error('connection lost'));
  const service = createLinkService(repository, 'https://lnk.example');
  nextCodes('free000', 'free001');
  await expect(service.create('https://example.com/')).rejects.toThrow('connection lost');
  expect(insert).toHaveBeenCalledTimes(1);
});
