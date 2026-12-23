import 'server-only';
import type { Pool, QueryConfig } from 'pg';
import { hashOtp, sameHash } from '@/lib/crypto';

export const trainingLogin = 'demo@fxl.test';
export function trainingToken(random: string) {
  return 'training.' + random + '.' + hashOtp('fxl-training-session-v1', random);
}
export function isTrainingToken(token?: string) {
  const m = token?.match(/^training\.([\w-]{43})\.([a-f0-9]{64})$/);
  return !!m && sameHash(m[2], hashOtp('fxl-training-session-v1', m[1]));
}

// Transaction-local selection works with transaction poolers. No public fallback,
// no persistent connection settings, and no schema names supplied by the browser.
const scope = 'SET LOCAL search_path TO fxl_training';
export function trainingPool(pool: Pool): Pool {
  return new Proxy(pool, {
    get(target, property) {
      if (property === 'query') return async (query: QueryConfig | string, values?: unknown[]) => {
        const client = await target.connect();
        try {
          await client.query('BEGIN');
          await client.query(scope);
          const result = await client.query(query, values);
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally { client.release(); }
      };
      if (property === 'connect') return async () => {
        const client = await target.connect();
        // Drizzle uses connect() only for explicit transactions and begins before user SQL.
        return {
          async query(query: QueryConfig | string, values?: unknown[]) {
            const text = typeof query === 'string' ? query : query.text;
            const result = await client.query(query, values);
            if (/^\s*begin\b/i.test(text)) {
              try { await client.query(scope); }
              catch (error) { client.release(true); throw error; }
            }
            return result;
          },
          release: () => client.release(),
        };
      }
      return Reflect.get(target,property);
    },
  });
}
