import { expect, test } from '@playwright/test';
import { signIn, uniqueSuffix } from './helpers';

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

for (const size of SIZES) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`browse structure and screenshot · ${size.name} · ${scheme}`, async ({ browser }) => {
      const s = uniqueSuffix();
      const page = await signIn(browser, `97${s}01`, 'Smoke', {
        viewport: { width: size.width, height: size.height },
        colorScheme: scheme,
      });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));

      await page.route('**/tile.openstreetmap.org/**', (route) =>
        route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSDAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64') }),
      );
      await page.reload();

      await expect(page.getByTestId('map-canvas')).toBeVisible();
      await expect(page.locator('.leaflet-control-attribution')).toBeVisible();
      if (size.name === 'phone') {
        await expect(page.getByRole('region', { name: 'Sparks' })).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
        await expect(page.getByRole('complementary', { name: 'Sparks' })).toHaveCount(0);
      } else {
        await expect(page.getByRole('complementary', { name: 'Sparks' })).toBeVisible();
        await expect(page.getByRole('link', { name: /Create Spark/ })).toBeVisible();
        await expect(page.getByRole('region', { name: 'Sparks' })).toHaveCount(0);
      }
      await expect(page.getByRole('searchbox', { name: 'Search Sparks' })).toBeVisible();
      await expect(page.getByRole('group', { name: 'Category' }).getByRole('button')).toHaveCount(7);

      // Wait for data and let the entrance animations (pin drop, row stagger) finish so the shot is representative.
      await expect(page.locator('.sp-row, .sp-state').first()).toBeVisible();
      await page.waitForTimeout(1200);

      await page.screenshot({ path: `test-results/browse-${size.name}-${scheme}.png` });
      expect(errors).toEqual([]);
    });
  }
}
