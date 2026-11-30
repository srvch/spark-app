import type { Deps } from '../deps';
import { runRatingPrompts, runReminders } from '../modules/reminders/service';
import { runSosEscalation } from '../modules/safety/escalation';
import { checkPushReceipts } from '../modules/notifications/receipts';
import { reconcilePayments } from '../modules/pro/reconcile';

/** Checks for due reminders every minute. */
export function startReminderJob(deps: Deps): NodeJS.Timeout {
  const run = () =>
    runReminders(deps)
      .then(() => runRatingPrompts(deps))
      .then(() => runSosEscalation(deps))
      .then(() => checkPushReceipts(deps.db))
      .then(() => reconcilePayments(deps))
      .catch((err) => console.error('reminder job failed', err));
  void run();
  return setInterval(run, 60_000);
}
