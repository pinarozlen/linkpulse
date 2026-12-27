import { isIP } from 'node:net';
import { z } from 'zod';

export interface Config {
  databaseUrl: string;
  /** Origin only, without a trailing slash. */
  publicBaseUrl: string;
  port: number;
  /** IP addresses and CIDR ranges whose forwarded headers are believed. */
  trustProxy: string[];
  createRateLimitPerMinute: number;
}

function isOrigin(value: string): boolean {
  const url = URL.parse(value);
  return (
    url !== null &&
    ['http:', 'https:'].includes(url.protocol) &&
    // Rejects paths, queries, fragments and credentials.
    url.href === `${url.origin}/`
  );
}

function isAddressOrRange(value: string): boolean {
  const [address = '', prefix, ...rest] = value.split('/');
  const version = isIP(address);
  if (version === 0 || rest.length > 0) {
    return false;
  }
  return (
    prefix === undefined ||
    (/^\d{1,3}$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128))
  );
}

function integer(min: number, max: number, defaultValue: number) {
  return z
    .string()
    .regex(/^\d+$/, 'must be a whole number')
    .transform(Number)
    .refine((value) => value >= min && value <= max, `must be between ${min} and ${max}`)
    .default(defaultValue);
}

const schema = z.object({
  DATABASE_URL: z
    .string('is required')
    .refine(
      (value) => ['postgres:', 'postgresql:'].includes(URL.parse(value)?.protocol ?? ''),
      'must be a postgres:// URL',
    ),
  PUBLIC_BASE_URL: z
    .string('is required')
    .refine(isOrigin, 'must be an http or https origin without a path')
    .transform((value) => new URL(value).origin),
  PORT: integer(1, 65535, 3000),
  TRUST_PROXY: z
    .string()
    .transform((value) => value.split(',').map((entry) => entry.trim()))
    .refine(
      (entries) => entries.every(isAddressOrRange),
      'must be a comma-separated list of IP addresses or CIDR ranges',
    )
    .default([]),
  CREATE_RATE_LIMIT_PER_MINUTE: integer(1, 1_000_000, 10),
});

/** Parses the environment. Errors name the variable but never include its value. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  // Compose passes unset variables through as empty strings.
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = schema.safeParse(present);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
    throw new Error(`Invalid configuration: ${problems.join('; ')}`);
  }
  return {
    databaseUrl: result.data.DATABASE_URL,
    publicBaseUrl: result.data.PUBLIC_BASE_URL,
    port: result.data.PORT,
    trustProxy: result.data.TRUST_PROXY,
    createRateLimitPerMinute: result.data.CREATE_RATE_LIMIT_PER_MINUTE,
  };
}
