import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('.env', import.meta.url)), quiet: true });

function integer(value, fallback, min, max, name) {
  const parsed = value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  }
  return parsed;
}

export function readConfig(env = process.env) {
  return {
    apiKey: (env.OPENAI_API_KEY || '').trim(),
    model: (env.OPENAI_MODEL || 'gpt-6.1-terra').trim(),
    port: integer(env.PORT, 3000, 1, 65535, 'PORT'),
    rateLimitMax: integer(env.RATE_LIMIT_MAX, 30, 1, 1000, 'RATE_LIMIT_MAX'),
    trustProxyHops: integer(env.TRUST_PROXY_HOPS, 0, 0, 5, 'TRUST_PROXY_HOPS'),
  };
}
