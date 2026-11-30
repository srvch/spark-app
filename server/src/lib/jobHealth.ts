import type { Deps } from '../deps';

/**
 * Runs one background step on its own. A failure is logged and counted, so one broken step never stops the others,
 * and an admin can see which steps are failing (GET /admin/health). A success clears the count.
 */
export async function runJob(deps: Pick<Deps, 'redis'>, name: string, step: () => Promise<unknown>): Promise<void> {
  try {
    await step();
    await deps.redis.del(`job:fail:${name}`, `job:last:${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const count = await deps.redis.incr(`job:fail:${name}`);
    await deps.redis.set(`job:last:${name}`, message.slice(0, 300));
    console.error(`[job ${name}] failed (${count} in a row): ${message}`);
  }
}

export interface FailingJob {
  name: string;
  consecutiveFailures: number;
  lastError: string | null;
}

export async function failingJobs(deps: Pick<Deps, 'redis'>): Promise<FailingJob[]> {
  const keys = await deps.redis.keys('job:fail:*');
  const out: FailingJob[] = [];
  for (const key of keys) {
    const name = key.slice('job:fail:'.length);
    const count = Number(await deps.redis.get(key));
    out.push({ name, consecutiveFailures: count, lastError: await deps.redis.get(`job:last:${name}`) });
  }
  return out.sort((a, b) => b.consecutiveFailures - a.consecutiveFailures);
}
