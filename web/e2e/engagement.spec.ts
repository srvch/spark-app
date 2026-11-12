import { expect, test } from '@playwright/test';
import { completeSignIn, signIn, skipTour, uniqueSuffix } from './helpers';

test('a new user sees the welcome tour once, and it is remembered', async ({ browser }) => {
  const s = uniqueSuffix();
  const page = await signIn(browser, `97${s}11`, 'Newbie', { tour: 'show' });
  await expect(page.getByRole('heading', { name: 'Small meetups, close to you' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Join, then see the exact place' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Stay in the loop' })).toBeVisible();
  // The tour closes at once and saves "seen" in the background: wait for that save before reloading.
  const saved = page.waitForResponse((r) => r.url().includes('/api/me') && r.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.getByRole('heading', { name: 'Sparks near you' })).toBeVisible();
  await saved;

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sparks near you' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0); // not shown again
});

test('share link opens a public page, joining signs in and returns, then host and member chat', async ({ browser }) => {
  const s = uniqueSuffix();
  const title = `E2E share and chat ${s}`;
  const host = await signIn(browser, `97${s}21`, 'Hosty');

  // Host creates a Spark and gets the shareable link from the dialog that opens.
  await host.getByRole('link', { name: /^Create( Spark)?$/ }).first().click();
  await host.getByLabel('Title').fill(title);
  await host.getByLabel('Exact venue').fill('Corner table at Blue Tokai');
  await host.getByRole('button', { name: 'Create Spark' }).click();
  await expect(host.getByRole('heading', { name: 'Your Spark is live' })).toBeVisible();
  const link = await host.getByRole('textbox', { name: 'Link to this Spark' }).inputValue();
  expect(link).toMatch(/\/s\/[0-9a-f-]{36}$/);
  await host.getByRole('button', { name: 'Close' }).click();

  // A stranger (not signed in) follows the link: the preview page sends them to the public Spark page.
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', geolocation: { latitude: 12.9716, longitude: 77.5946 }, permissions: ['geolocation'] });
  const visitor = await ctx.newPage();
  await visitor.goto(link);
  await expect(visitor).toHaveURL(/\/join\/[0-9a-f-]{36}$/);
  await expect(visitor.getByRole('heading', { name: title })).toBeVisible();
  await expect(visitor.getByText(/exact venue is shared once you join/i)).toBeVisible();
  await expect(visitor.getByText('Blue Tokai')).toHaveCount(0); // never shown to strangers

  // Joining asks them to sign in, then brings them back to this very Spark.
  await visitor.getByRole('button', { name: 'Join Spark' }).click();
  await expect(visitor).toHaveURL(/\/login$/);
  await completeSignIn(visitor, `97${s}22`, 'Visitor');
  await skipTour(visitor);
  await expect(visitor).toHaveURL(/\/sparks\/[0-9a-f-]{36}/);
  await expect(visitor.getByRole('heading', { name: title })).toBeVisible();
  await visitor.getByRole('button', { name: 'Join Spark' }).click();
  await expect(visitor.getByTestId('venue')).toContainText('Blue Tokai');

  // Members can add it to a calendar: the file has the exact venue and two alarms.
  const cal = await visitor.getByRole('link', { name: 'Add to calendar' }).getAttribute('href');
  const ics = await visitor.request.get(cal!);
  expect(ics.status()).toBe(200);
  const body = await ics.text();
  expect(body).toContain('BEGIN:VCALENDAR');
  expect(body).toContain('Blue Tokai');
  expect(body.match(/BEGIN:VALARM/g)).toHaveLength(2);

  // Chat, both ways (it polls every few seconds).
  await visitor.getByRole('radio', { name: /^Chat/ }).click();
  await visitor.getByRole('textbox', { name: 'Message' }).fill('Hello from the visitor');
  await visitor.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(visitor.getByText('Hello from the visitor')).toBeVisible();

  await host.reload();
  await host.getByRole('radio', { name: /^Chat/ }).click();
  await expect(host.getByText('Hello from the visitor')).toBeVisible({ timeout: 15_000 });
  await host.getByRole('textbox', { name: 'Message' }).fill('Welcome, see you there');
  await host.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(visitor.getByText('Welcome, see you there')).toBeVisible({ timeout: 15_000 });

  // A reminder setting is saved and survives a reload.
  await visitor.goto('/profile');
  const reminders = visitor.getByRole('switch', { name: 'Reminders before Sparks start' });
  await expect(reminders).toHaveAttribute('aria-checked', 'true');
  await reminders.click();
  await expect(reminders).toHaveAttribute('aria-checked', 'false');
  await visitor.reload();
  await expect(visitor.getByRole('switch', { name: 'Reminders before Sparks start' })).toHaveAttribute('aria-checked', 'false');
});
