import type { Deps } from '../deps';
import { runRatingPrompts, runReminders } from '../modules/reminders/service';
import { runSosEscalation } from '../modules/safety/escalation';
import { checkPushReceipts } from '../modules/notifications/receipts';

/** Checks for due reminders every minute. */
export function startReminderJob(deps: Deps): NodeJS.Timeout {
  const run = () =>
    runReminders(deps)
      .then(() => runRatingPrompts(deps))
      .then(() => runSosEscalation(deps))
      .then(() => checkPushReceipts(deps.db))
      .catch((err) => console.error('reminder job failed', err));
  void run();
  return setInterval(run, 60_000);
}
