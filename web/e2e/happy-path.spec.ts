import { expect, test, type Browser } from '@playwright/test';

async function signIn(browser: Browser, digits: string, name: string) {
  const ctx = await browser.newContext({
    baseURL: 'http://localhost:5173',
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ['geolocation'],
  });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('Mobile number').fill(digits);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  const { code } = await (await page.request.get(`/api/dev/otp/${encodeURIComponent('+91' + digits)}`)).json();
  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Sparks near you' })).toBeVisible();
  return page;
}

test('host creates a Spark, another user finds it, joins, and sees the venue', async ({ browser }) => {
  const suffix = String(Date.now()).slice(-6);
  const hostPage = await signIn(browser, `98${suffix}01`, 'Host');
  const guestPage = await signIn(browser, `98${suffix}02`, 'Guest');

  const title = `E2E study jam ${suffix}`;
  await hostPage.getByRole('link', { name: 'Create' }).click();
  await hostPage.getByLabel('Title').fill(title);
  await hostPage.getByLabel('Exact venue').fill('Table by the window, Blue Tokai');
  await hostPage.getByRole('button', { name: 'Create Spark' }).click();
  await expect(hostPage.getByRole('heading', { name: title })).toBeVisible();

  await guestPage.reload();
  await expect(guestPage.getByText(title)).toBeVisible();
  await guestPage.getByText(title).click();
  await expect(guestPage.getByText(/exact venue is shared once you join/i)).toBeVisible();
  await expect(guestPage.getByText('Blue Tokai')).toHaveCount(0);

  await guestPage.getByRole('button', { name: 'Join Spark' }).click();
  await expect(guestPage.getByTestId('venue')).toContainText('Blue Tokai');

  await hostPage.reload();
  await expect(hostPage.getByText('2/6 joined')).toBeVisible();
  await hostPage.getByRole('link', { name: 'Inbox' }).click();
  await expect(hostPage.getByText('Someone joined your Spark')).toBeVisible();
});
