import { randomInt } from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const CODE_LENGTH = 7;

/** Generates an unpredictable short code. Uniqueness is enforced by the database. */
export function generateCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}

export function isCode(value: string): boolean {
  return value.length === CODE_LENGTH && [...value].every((char) => ALPHABET.includes(char));
}
