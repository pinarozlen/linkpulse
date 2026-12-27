import { expect, it } from 'vitest';
import { generateCode, isCode } from '../../src/links/code.ts';

it('generates 7 base62 characters', () => {
  for (let i = 0; i < 1000; i++) {
    expect(generateCode()).toMatch(/^[0-9A-Za-z]{7}$/);
  }
});

it('uses the whole alphabet and does not repeat itself', () => {
  const codes = Array.from({ length: 2000 }, generateCode);
  expect(new Set(codes).size).toBe(codes.length);
  expect(new Set(codes.join('')).size).toBe(62);
});

it('recognises well-formed codes', () => {
  expect(isCode('aZ3kP9x')).toBe(true);
  for (const value of ['', 'short', 'toolong1', 'abc-123', 'abcdef\n', 'abcdefg\n']) {
    expect(isCode(value)).toBe(false);
  }
});
