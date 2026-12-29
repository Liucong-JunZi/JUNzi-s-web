import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/\/api\/(?!index\.ts)/, route => route.fulfill({ json: {} }));
});

test('scroll stays native and a second link supersedes a pending reveal', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.home-hero-title')).toBeVisible();
  await page.mouse.wheel(0, 180);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(180);
  await page.evaluate(() => {
    document.querySelector<HTMLAnchorElement>('header nav a[href="/blog"]')!.click();
    document.querySelector<HTMLAnchorElement>('header nav a[href="/friends"]')!.click();
  });
  await expect(page.getByTestId('friend-links-page')).toBeVisible();
  await expect(page.locator('[data-page-wave], .page-pixels')).toHaveCount(0);
  await expect(page).toHaveURL(/\/friends$/);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('portrait moves only when motion is enabled', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const portrait = page.locator('.home-portrait img');
  await portrait.evaluate((img: HTMLImageElement) => img.decode());
  const firstFrame = await portrait.screenshot();
  await expect.poll(async () => firstFrame.equals(await portrait.screenshot())).toBe(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Chrome can strip the SVG fragment from currentSrc. Verify the actual rendered frames.
  await portrait.evaluate((img: HTMLImageElement) => img.decode());
  const still = await portrait.screenshot();
  await page.waitForTimeout(700);
  expect(still.equals(await portrait.screenshot())).toBe(true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(async () => still.equals(await portrait.screenshot())).toBe(false);
});

test('keyboard navigation works without WebGL and respects reduced motion', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = new Proxy(original, {
      apply(target, canvas, args) {
        return args[0] === 'webgl2' ? null : Reflect.apply(target, canvas, args);
      },
    });
  });
  await page.goto('/');
  await page.locator('header nav a[href="/friends"]').press('Enter');
  await expect(page.getByTestId('friend-links-page')).toBeVisible();
  await expect(page.locator('[data-page-wave], .page-pixels')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('header nav a[href="/"]').click();
  await expect(page.locator('.home-hero-title')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('[data-page-wave], .page-pixels')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
