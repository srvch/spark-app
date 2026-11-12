import { expect, test } from '@playwright/test';
import { signIn, uniqueSuffix } from './helpers';

test('bio, follow a host from their profile, and a weekly Spark with a QR code', async ({ browser }) => {
  const s = uniqueSuffix();
  const host = await signIn(browser, `96${s}31`, 'Weekly Host');
  const hostId = await host.evaluate(async () => (await (await fetch('/api/me', { credentials: 'include' })).json()).userId);

  // The host writes a short bio; it saves and survives a reload.
  await host.goto('/profile');
  await host.getByRole('textbox', { name: 'Short bio' }).fill('Badminton on weekends');
  await host.getByRole('button', { name: 'Save bio' }).click();
  await expect(host.getByText('Saved.')).toBeVisible();
  await host.reload();
  await expect(host.getByRole('textbox', { name: 'Short bio' })).toHaveValue('Badminton on weekends');

  // A visitor opens the host's profile, follows them, and sees it in their Following list.
  const fan = await signIn(browser, `96${s}32`, 'Fan');
  await fan.goto(`/people/${hostId}`);
  await expect(fan.getByRole('heading', { name: 'Weekly Host' })).toBeVisible();
  await expect(fan.getByText('Badminton on weekends')).toBeVisible();
  await fan.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(fan.getByRole('button', { name: 'Following' })).toBeVisible();
  await fan.goto('/profile');
  await expect(fan.getByRole('link', { name: 'Weekly Host' })).toBeVisible();

  // The host creates a Spark that repeats every week for 4 weeks.
  const title = `E2E weekly ${s}`;
  await host.goto('/create');
  await host.getByLabel('Title').fill(title);
  await host.getByLabel('Exact venue').fill('Court 3, Indoor Stadium');
  await host.getByRole('radio', { name: 'Every week' }).click();
  await host.getByRole('button', { name: 'Create Spark' }).click();

  // It opens with the share dialog: the QR code and poster are there.
  await expect(host.getByRole('heading', { name: 'Your Spark is live' })).toBeVisible();
  await host.getByRole('button', { name: 'Show QR code' }).click();
  await expect(host.getByRole('img', { name: `QR code for ${title}` })).toBeVisible();
  await expect(host.getByRole('button', { name: 'Download poster' })).toBeVisible();
  await host.getByRole('button', { name: 'Close' }).click();

  // The Spark is marked weekly, and the host can stop it.
  await expect(host.getByText('Weekly', { exact: true })).toBeVisible();
  await host.getByRole('button', { name: 'Stop repeating' }).click();
  await expect(host.getByText('Weekly · ended')).toBeVisible();
});
