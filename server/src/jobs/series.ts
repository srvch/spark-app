import type { Deps } from '../deps';
import { generateDueOccurrences } from '../modules/sparks/series';

/** Creates the next occurrence of repeating Sparks every 15 minutes. */
export function startSeriesJob(deps: Deps): NodeJS.Timeout {
  const run = () => generateDueOccurrences(deps).catch((err) => console.error('series job failed', err));
  void run();
  return setInterval(run, 15 * 60_000);
}
