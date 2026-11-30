import type { Deps } from '../deps';
import { AppError } from '../errors';

/**
 * Counts an action in a time window (kept in Redis) and refuses it once the limit is passed.
 * The key names the person or address and the action, e.g. `rl:report:<userId>`.
 */
export async function limitAction(deps: Deps, key: string, limit: number, windowS: number): Promise<void> {
  const res = await deps.redis.multi().incr(key).expire(key, windowS, 'NX').exec();
  if (!res) throw new Error('redis transaction aborted');
  for (const [err] of res) if (err) throw err;
  const n = res[0][1] as number;
  if (n > limit) throw new AppError(429, 'rate_limited', 'You are doing that too often. Try again in a while.');
}
