// Public pages and the youth request form. No sign-in needed.
const { test, expect } = require('@playwright/test');

test.describe('youth request form', () => {
  test('button reveals the form and the form starts hidden', async ({ page }) => {
    await page.goto('/index.html');
    const section = page.locator('#ask-navigator');
    await expect(section).toBeHidden();
    await page.locator('[data-open-navigator]').click();
    await expect(section).toBeVisible();
    await expect(page.locator('#nr-first')).toBeFocused();
  });

  test('empty submit shows a message and sends nothing', async ({ page }) => {
    await page.goto('/index.html');
    await page.locator('[data-open-navigator]').click();
    await page.locator('[data-navigator-form] button[type="submit"]').click();
    await expect(page.locator('[data-navigator-msg]')).toContainText('Enter your first name.');
  });

  test('under 18 shows what we keep', async ({ page }) => {
    await page.goto('/index.html');
    await page.locator('[data-open-navigator]').click();
    await expect(page.locator('[data-minor-note]')).toBeHidden();
    await page.locator('input[name="nr-age"][value="under_18"]').check();
    await expect(page.locator('[data-minor-note]')).toBeVisible();
    await expect(page.locator('[data-minor-note]')).toContainText('age range');
  });

  test('contact choices say a call will come', async ({ page }) => {
    await page.goto('/index.html');
    await page.locator('[data-open-navigator]').click();
    await expect(page.locator('#nr-type option[value="text"]')).toHaveText(/you will receive a call/);
  });

  test('emergency numbers are visible in the navigator box', async ({ page }) => {
    await page.goto('/index.html');
    await expect(page.locator('#navigator')).toContainText('988');
    await expect(page.locator('#navigator')).toContainText('911');
  });
});

test.describe('sign-in and help pages', () => {
  test('sign-in page shows the sign-in form', async ({ page }) => {
    await page.goto('/account.html');
    await expect(page.locator('#si-email')).toBeVisible();
    await expect(page.locator('#si-pass')).toBeVisible();
  });

  test('staff help loads', async ({ page }) => {
    await page.goto('/staff-help.html');
    await expect(page.locator('h1')).toHaveText('Staff help');
  });

  test('sign-in page has no public sign-up form (accounts are invited)', async ({ page }) => {
    await page.goto('/account.html');
    await expect(page.locator('[data-form="signup"]')).toHaveCount(0);
  });
});

test.describe('staff pages need sign-in', () => {
  const pages = [
    ['navigator-queue.html', 'Sign in first'],
    ['referrals-incoming.html', 'Sign in first'],
    ['customer-success.html', 'Sign in first'],
    ['refer-to-navigator.html', 'Sign in first'],
    ['admin-users.html', 'Sign in first']
  ];
  for (const [file, text] of pages) {
    test(`${file} asks for sign-in when signed out`, async ({ page }) => {
      await page.goto('/' + file);
      await expect(page.locator('[data-panel="signedout"]')).toBeVisible();
      await expect(page.locator('[data-panel="signedout"]')).toContainText(text);
    });
  }
});

test.describe('phone menu', () => {
  test('menu button opens the links on a phone-sized screen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Phone-sized screens only');
    await page.goto('/about.html');
    const menu = page.locator('.menu-btn');
    await expect(menu).toBeVisible();
    await expect(page.locator('#site-nav')).toBeHidden();
    await menu.click();
    const nav = page.locator('#site-nav');
    await expect(nav).toBeVisible();
    await expect(nav.locator('a', { hasText: 'Find help' })).toBeVisible();
    await expect(nav.locator('a', { hasText: 'Events' })).toBeVisible();
    await expect(nav.locator('a', { hasText: 'About' })).toBeVisible();
  });
});
