import { describe, expect, it } from 'vitest';
import { normalizeUrl } from '../../src/links/url.ts';

const normalize = (url: string) => normalizeUrl(url, 'https://lnk.example');

describe('normalizeUrl', () => {
  it.each([
    ['https://example.com/a?x=1#top', 'https://example.com/a?x=1#top'],
    ['http://example.com', 'http://example.com/'],
    ['HTTPS://EXAMPLE.com:443/A', 'https://example.com/A'],
    ['https://example.com/a b/é', 'https://example.com/a%20b/%C3%A9'],
    ['https://bücher.example/', 'https://xn--bcher-kva.example/'],
    ['https://notlnk.example/', 'https://notlnk.example/'],
    [
      'https://example.com/?next=https://lnk.example/',
      'https://example.com/?next=https://lnk.example/',
    ],
  ])('accepts %s', (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it.each([
    ['empty', ''],
    ['relative path', '/path'],
    ['single word', 'hello'],
    ['email address', 'user@example.com'],
    ['credentials without a scheme', 'user:pass@example.com'],
    ['own host without a scheme', 'lnk.example/abc'],
    ['scheme-relative', '//example.com'],
    ['javascript', 'javascript:alert(1)'],
    ['disguised javascript', ' java\nscript:alert(1)'],
    ['data', 'data:text/html,hi'],
    ['ftp', 'ftp://example.com/'],
    ['no host', 'https://'],
    ['username', 'https://user@example.com/'],
    ['username and password', 'https://user:pass@example.com/'],
    ['own host', 'https://lnk.example/abc'],
    ['own host in capitals', 'https://LNK.EXAMPLE/abc'],
    ['own host over http', 'http://lnk.example/abc'],
    ['own host on another port', 'https://lnk.example:8443/abc'],
    ['own host with a trailing dot', 'https://lnk.example./abc'],
  ])('rejects %s', (_name, input) => {
    expect(() => normalize(input)).toThrow(expect.objectContaining({ code: 'INVALID_URL' }));
  });

  it.each([
    ['google.com', 'https://google.com/'],
    ['  google.com ', 'https://google.com/'],
    ['www.google.com/search?q=a:b', 'https://www.google.com/search?q=a:b'],
    ['example.com:8080/path', 'https://example.com:8080/path'],
    ['example.com?next=http://other.example', 'https://example.com/?next=http://other.example'],
    ['bücher.example', 'https://xn--bcher-kva.example/'],
  ])('assumes https for %s', (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it('limits length before normalization', () => {
    const longest = 'https://example.com/'.padEnd(2048, 'a');
    expect(normalize(longest)).toBe(longest);
    expect(() => normalize(`${longest}a`)).toThrow('2048');
    // Normalizes to a short URL, but the input itself is too long.
    expect(() => normalize(`https://example.com/${'a/../'.repeat(500)}`)).toThrow('2048');
  });

  it('limits length after normalization', () => {
    expect(() => normalize(`https://example.com/${'é'.repeat(1000)}`)).toThrow('2048');
  });
});
