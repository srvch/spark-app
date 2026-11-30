import type { Deps } from '../deps';
import { runRatingPrompts, runReminders } from '../modules/reminders/service';
import { runSosEscalation } from '../modules/safety/escalation';
import { checkPushReceipts } from '../modules/notifications/receipts';
import { reconcilePayments } from '../modules/pro/reconcile';
import { runJob } from '../lib/jobHealth';

/** Runs the minute-by-minute steps. Each step is independent: a failure in one does not stop the others. */
export function startReminderJob(deps: Deps): NodeJS.Timeout {
  const run = async () => {
    await runJob(deps, 'reminders', () => runReminders(deps));
    await runJob(deps, 'rating-prompts', () => runRatingPrompts(deps));
    await runJob(deps, 'sos-escalation', () => runSosEscalation(deps));
    await runJob(deps, 'push-receipts', () => checkPushReceipts(deps.db));
    await runJob(deps, 'payment-reconcile', () => reconcilePayments(deps));
  };
  void run();
  return setInterval(run, 60_000);
}
