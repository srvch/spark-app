import { expect, test } from '@playwright/test';
import { signIn, uniqueSuffix } from './helpers';

test('host creates a Spark, another user finds it, joins, and sees the venue', async ({ browser }) => {
  const suffix = uniqueSuffix();
  const hostPage = await signIn(browser, `98${suffix}01`, 'Host');
  const guestPage = await signIn(browser, `98${suffix}02`, 'Guest');

  const title = `E2E study jam ${suffix}`;
  await hostPage.getByRole('link', { name: /^Create( Spark)?$/ }).first().click();
  await hostPage.getByLabel('Title').fill(title);
  await hostPage.getByLabel('Exact venue').fill('Table by the window, Blue Tokai');
  await hostPage.getByRole('button', { name: 'Create Spark' }).click();
  // a new Spark opens its share dialog; close it to carry on
  await expect(hostPage.getByRole('heading', { name: 'Your Spark is live' })).toBeVisible();
  await hostPage.getByRole('button', { name: 'Close' }).click();
  await expect(hostPage.getByRole('heading', { name: title })).toBeVisible();

  await guestPage.reload();
  await expect(guestPage.getByText(title)).toBeVisible();
  await guestPage.getByText(title).click();
  await expect(guestPage.getByText(/exact venue is shared once you join/i)).toBeVisible();
  await expect(guestPage.getByText('Blue Tokai')).toHaveCount(0);

  await guestPage.getByRole('button', { name: 'Join Spark' }).click();
  await expect(guestPage.getByTestId('venue')).toContainText('Blue Tokai');

  await hostPage.reload();
  await expect(hostPage.getByText('2 of 6 joined')).toBeVisible();
  await hostPage.getByRole('link', { name: /Inbox/ }).click();
  await expect(hostPage.getByText('Someone joined your Spark')).toBeVisible();
});
