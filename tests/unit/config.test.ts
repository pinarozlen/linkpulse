import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.ts';

const required = {
  DATABASE_URL: 'postgres://user:hunter2@db:5432/linkpulse',
  PUBLIC_BASE_URL: 'https://lnk.example',
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(required)).toEqual({
      databaseUrl: required.DATABASE_URL,
      publicBaseUrl: 'https://lnk.example',
      port: 3000,
    });
  });

  it('reads every variable', () => {
    const config = loadConfig({
      ...required,
      PORT: '8080',
    });
    expect(config.port).toBe(8080);
  });

  it('treats empty optional variables as unset', () => {
    const config = loadConfig({
      ...required,
      PORT: '',
    });
    expect(config).toEqual(loadConfig(required));
  });

  it('drops a trailing slash from the public base URL', () => {
    const config = loadConfig({ ...required, PUBLIC_BASE_URL: 'http://localhost:3000/' });
    expect(config.publicBaseUrl).toBe('http://localhost:3000');
  });

  it.each([
    ['DATABASE_URL', undefined],
    ['DATABASE_URL', 'mysql://user@db/linkpulse'],
    ['PUBLIC_BASE_URL', undefined],
    ['PUBLIC_BASE_URL', 'lnk.example'],
    ['PUBLIC_BASE_URL', 'ftp://lnk.example'],
    ['PUBLIC_BASE_URL', 'https://lnk.example/path'],
    ['PUBLIC_BASE_URL', 'https://user:pass@lnk.example'],
    ['PORT', 'abc'],
    ['PORT', '0'],
    ['PORT', '65536'],
  ])('names %s when it is %s', (name, value) => {
    expect(() => loadConfig({ ...required, [name]: value })).toThrow(name);
  });

  it('does not reveal values in errors', () => {
    const env = { ...required, DATABASE_URL: 'mysql://user:hunter2@db/linkpulse' };
    expect(() => loadConfig(env)).toThrow(/^(?!.*hunter2)/s);
  });
});
