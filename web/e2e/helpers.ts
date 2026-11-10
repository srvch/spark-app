import { expect, type Browser, type Page } from '@playwright/test';

export function uniqueSuffix(): string {
  return String(Math.floor(Math.random() * 900000) + 100000);
}

export async function signIn(
  browser: Browser,
  digits: string,
  name: string,
  opts: { viewport?: { width: number; height: number }; colorScheme?: 'light' | 'dark' } = {},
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
