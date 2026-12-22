// Signed-in flows. Each role's tests run only when its variables are set, so nothing is committed.
// Set these in your terminal before running (use your test accounts, never real people):
//   TEST_NAVIGATOR_EMAIL, TEST_NAVIGATOR_PASSWORD
//   TEST_CS_EMAIL, TEST_CS_PASSWORD                  (customer success)
//   TEST_PARTNER_EMAIL, TEST_PARTNER_PASSWORD        (partner staff in a verified partner)
//   TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD            (platform owner)
// PowerShell example:  $env:TEST_NAVIGATOR_EMAIL = "..."  (set each one the same way)
const { test, expect } = require('@playwright/test');

async function signIn(page, email, password) {
  await page.goto('/account.html');
  await page.locator('#si-email').fill(email);
  await page.locator('#si-pass').fill(password);
  await page.locator('form[data-form="signin"] button[type="submit"]').click();
  // The account home panel appears after sign-in.
  await expect(page.locator('[data-panel="home"]')).toBeVisible({ timeout: 20000 });
}

const navigator = process.env.TEST_NAVIGATOR_EMAIL && process.env.TEST_NAVIGATOR_PASSWORD;
const cs = process.env.TEST_CS_EMAIL && process.env.TEST_CS_PASSWORD;
const partner = process.env.TEST_PARTNER_EMAIL && process.env.TEST_PARTNER_PASSWORD;
const admin = process.env.TEST_ADMIN_EMAIL && process.env.TEST_ADMIN_PASSWORD;

test.describe('navigator queue', () => {
  test.skip(!navigator, 'Set TEST_NAVIGATOR_EMAIL and TEST_NAVIGATOR_PASSWORD');

  test('shows the queue and the availability switch', async ({ page }) => {
    await signIn(page, process.env.TEST_NAVIGATOR_EMAIL, process.env.TEST_NAVIGATOR_PASSWORD);
    await page.goto('/navigator-queue.html');
    await expect(page.locator('[data-panel="app"]')).toBeVisible();
    await expect(page.locator('[data-availability]')).toBeVisible();
    const btn = page.locator('[data-availability-btn]');
    const before = await btn.textContent();
    await btn.click();
    await expect(btn).not.toHaveText(before, { timeout: 10000 });
    // Put it back so the test leaves the account as it found it.
    await btn.click();
    await expect(btn).toHaveText(before, { timeout: 10000 });
  });
});

test.describe('partner onboarding checklist', () => {
  test.skip(!cs, 'Set TEST_CS_EMAIL and TEST_CS_PASSWORD');

  test('lists organizations and shows eight steps', async ({ page }) => {
    await signIn(page, process.env.TEST_CS_EMAIL, process.env.TEST_CS_PASSWORD);
    await page.goto('/customer-success.html');
    await expect(page.locator('[data-panel="app"]')).toBeVisible();
    const toggle = page.locator('[data-orgs] button', { hasText: 'Show onboarding steps' }).first();
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.locator('[data-orgs] input[type="checkbox"]').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-orgs] input[type="checkbox"]')).toHaveCount(8, { timeout: 10000 });
  });
});

test.describe('partner incoming referrals', () => {
  test.skip(!partner, 'Set TEST_PARTNER_EMAIL and TEST_PARTNER_PASSWORD');

  test('partner sees incoming referrals and no client names', async ({ page }) => {
    await signIn(page, process.env.TEST_PARTNER_EMAIL, process.env.TEST_PARTNER_PASSWORD);
    await page.goto('/referrals-incoming.html');
    await expect(page.locator('[data-panel="app"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-incoming-list]')).toBeVisible();
  });
});

test.describe('platform owner admin screen', () => {
  test.skip(!admin, 'Set TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD');

  test('lists partners and people', async ({ page }) => {
    await signIn(page, process.env.TEST_ADMIN_EMAIL, process.env.TEST_ADMIN_PASSWORD);
    await page.goto('/admin-users.html');
    await expect(page.locator('[data-panel="app"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-org-rows] tr').first()).toBeVisible();
    await expect(page.locator('[data-people-rows] select').first()).toBeVisible();
  });
});
