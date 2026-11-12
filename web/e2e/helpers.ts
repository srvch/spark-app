import { expect, type Browser, type Page } from '@playwright/test';

export function uniqueSuffix(): string {
  return String(Math.floor(Math.random() * 900000) + 100000);
}

/** Signs in on the page that is currently showing the sign-in card (works from /login or after a redirect to it). */
export async function completeSignIn(page: Page, digits: string, name: string): Promise<void> {
  await page.getByLabel('Mobile number').fill(digits);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  const { code } = await (await page.request.get(`/api/dev/otp/${encodeURIComponent('+91' + digits)}`)).json();
  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: 'Verify' }).click();
}

/** New accounts get a short welcome tour; most tests just want it out of the way. */
export async function skipTour(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Small meetups, close to you' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

export async function signIn(
  browser: Browser,
  digits: string,
  name: string,
  opts: { viewport?: { width: number; height: number }; colorScheme?: 'light' | 'dark'; tour?: 'skip' | 'show' } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    baseURL: 'http://localhost:5173',
    viewport: opts.viewport,
    colorScheme: opts.colorScheme,
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ['geolocation'],
  });
  const page = await ctx.newPage();
  await page.goto('/login');
  await completeSignIn(page, digits, name);
  if (opts.tour === 'show') return page; // the caller wants to see the tour
  await skipTour(page);
  await expect(page.getByRole('heading', { name: 'Sparks near you' })).toBeVisible();
  return page;
}
