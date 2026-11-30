import type { Deps } from '../deps';
import { generateDueOccurrences } from '../modules/sparks/series';
import { runJob } from '../lib/jobHealth';

/** Creates the next occurrence of repeating Sparks every 15 minutes. */
export function startSeriesJob(deps: Deps): NodeJS.Timeout {
  const run = () => runJob(deps, 'series', () => generateDueOccurrences(deps));
  void run();
  return setInterval(run, 15 * 60_000);
}
