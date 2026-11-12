import { expect, test } from '@playwright/test';
import { signIn, uniqueSuffix } from './helpers';

test('a full Spark takes people onto the waitlist, and the host dashboard shows it', async ({ browser }) => {
  const s = uniqueSuffix();
  const host = await signIn(browser, `95${s}41`, 'Coach');
  const first = await signIn(browser, `95${s}42`, 'First');
  const second = await signIn(browser, `95${s}43`, 'Second');
  const title = `E2E beginner ${s}`;

  // A beginner Spark for 2 people: the host plus one.
  await host.goto('/create');
  await host.getByLabel('Title').fill(title);
  await host.getByLabel('Exact venue').fill('Court 2, Indoor Stadium');
  await host.getByLabel('Max people').fill('2');
  await host.getByRole('radio', { name: 'Beginner' }).click();
  await host.getByRole('button', { name: 'Create Spark' }).click();
  await expect(host.getByRole('heading', { name: 'Your Spark is live' })).toBeVisible();
  await host.getByRole('button', { name: 'Close' }).click();
  const sparkUrl = host.url();

  // The first person takes the last place; the second is queued.
  await first.goto(sparkUrl);
  await first.getByRole('button', { name: 'Join Spark' }).click();
  await expect(first.getByText("You're in")).toBeVisible();

  await second.goto(sparkUrl);
  await second.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(second.getByText('On the waitlist')).toBeVisible();

  // The host sees the waitlist on the dashboard.
  await host.goto('/host');
  await expect(host.getByRole('link', { name: title })).toBeVisible();
  const card = host.getByRole('listitem').filter({ hasText: title });
  await expect(card.getByText('Waitlist')).toBeVisible();

  // When the first person leaves, the second is moved in.
  await first.goto(sparkUrl);
  await first.getByRole('button', { name: 'Leave', exact: true }).click();
  await second.reload();
  await expect(second.getByText("You're in")).toBeVisible();
});
