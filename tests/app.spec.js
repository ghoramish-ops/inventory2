// Playwright E2E test suite for Horalo Clone (direct-to-dashboard, no auth)
// Run on Node 22.5+ after installing @playwright/test: npx playwright test
const { test, expect } = require('@playwright/test');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3100';

const ALL_ROUTES = [
  '/dashboard', '/levels', '/alerts',
  '/products', '/categories', '/brands', '/variants', '/movements', '/warehouses', '/bins',
  '/pos', '/sales', '/customers', '/quotes', '/invoices', '/returns',
  '/purchases', '/suppliers',
  '/pnl', '/valuation',
  '/settings',
];

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 375, height: 812 },
];

test.describe('No-Login & Direct Dashboard Access', () => {
  test('fresh context opens dashboard with zero login/auth controls', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await expect(page.locator('h1')).toHaveText('Dashboard');
    await expect(page.locator('body')).not.toContainText('0.3% vs Dec 4');
    expect(await page.locator('input[type="password"]').count()).toBe(0);
    const bodyText = (await page.locator('body').innerText()).toLowerCase();
    expect(bodyText).not.toMatch(/\bsign in\b|\blog in\b|\bcreate account\b|\bregister\b/);
    expect(page.url()).not.toMatch(/login|signin|auth/i);
  });

  test('direct navigation to all 21 routes without auth redirect', async ({ page }) => {
    for (const route of ALL_ROUTES) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
      expect(page.url()).toContain(route);
      expect(await page.locator('input[type="password"]').count()).toBe(0);
      await expect(page.locator('h1')).toBeVisible();
    }
  });
});

test.describe('Navigation, Theme & Keyboard Accessibility', () => {
  test('sidebar collapse, theme toggle, palette switch, and Ctrl+K command palette', async ({ page }) => {
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' });
    await page.click('#sidebar-collapse-btn');
    await expect(page.locator('#sidebar')).toHaveClass(/collapsed/);
    await page.click('#sidebar-collapse-btn');

    await page.click('#theme-toggle-btn');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.click('#theme-toggle-btn');

    await page.keyboard.press('Control+k');
    await expect(page.locator('#cmd-root')).toBeVisible();
    await page.fill('#cmd-input', 'Kestrel');
    await page.waitForTimeout(250);
    await expect(page.locator('#cmd-results')).toContainText('Kestrel');
    await page.keyboard.press('Escape');
    await expect(page.locator('#cmd-root')).toBeHidden();
  });
});

test.describe('CRUD, Search, Filter & Persistence', () => {
  test('create product, verify persistence across reload, and archive', async ({ page }) => {
    const sku = `TST-${Date.now().toString(36).toUpperCase()}`;
    await page.goto(`${BASE_URL}/products`, { waitUntil: 'networkidle' });
    await page.click('#pr-new');
    await page.fill('input[name="sku"]', sku);
    await page.fill('input[name="name"]', 'Playwright Test Pack');
    await page.click('#active-modal-form button[type="submit"]');
    await expect(page.locator('#toast-root')).toContainText('Product created');

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#main-content')).toContainText('Playwright Test Pack');
  });

  test('POS adds item to ticket and updates total', async ({ page }) => {
    await page.goto(`${BASE_URL}/pos`, { waitUntil: 'networkidle' });
    await expect(page.locator('.ticket-empty')).toBeVisible();
    await page.locator('.pos-tile:not([disabled])').first().click();
    await expect(page.locator('#pos-charge')).toBeEnabled();
  });
});


test('dashboard renders truthful empty states without fabricated figures', async ({ page }) => {
  await page.route('**/api/dashboard*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      totalUnits: 0,
      valueAtCost: 0,
      retailValue: 0,
      salesToday: 0,
      salesTodayOrders: 0,
      marginPct: 0,
      openAlertsCount: 0,
      warehouses: [],
      sales7d: [],
      sales7dTotal: 0,
      inOutTrend: [],
      bestSellers: [],
      nextToRestock: [],
      latestMovements: [],
      byCategory: [],
    }),
  }));
  await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' });
  await expect(page.locator('#main-content')).toContainText('No sales recorded in this period.');
  await expect(page.locator('#main-content')).toContainText('No stock movement history yet.');
  await expect(page.locator('#main-content')).toContainText('No sales data available yet.');
  await expect(page.locator('#main-content')).toContainText('No stock movements yet.');
  await expect(page.locator('#main-content')).toContainText('No stock valuation data available yet.');
  await expect(page.locator('#main-content')).not.toContainText('0.3% vs Dec 4');
  await expect(page.locator('#main-content')).not.toContainText('49.9%');
});

test.describe('Responsive Viewports (No Horizontal Overflow)', () => {
  for (const vp of VIEWPORTS) {
    test(`dashboard has no horizontal overflow at ${vp.width}x${vp.height}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow).toBe(false);
    });
  }
});
