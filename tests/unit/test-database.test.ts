import { expect, it } from 'vitest';
import { assertTestDatabase } from '../integration/database.ts';

it('accepts only the dedicated test database', () => {
  expect(() => assertTestDatabase('postgres://u:p@db:5432/linkpulse_test')).not.toThrow();
  expect(() => assertTestDatabase('postgres://u:p@db:5432/linkpulse')).toThrow('linkpulse_test');
  expect(() => assertTestDatabase(undefined)).toThrow('TEST_DATABASE_URL');
});
