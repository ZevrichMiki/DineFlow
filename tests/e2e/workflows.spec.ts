import { test, expect, type Page, type BrowserContext, type Locator } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
async function expectFullPhoto(image: Locator) {
  await expect
    .poll(() =>
      image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0),
    )
    .toBe(true);
  await expect(image).toHaveCSS('object-fit', 'contain');
  await expect(image).toHaveCSS('transform', 'none');
  expect(
    await image.evaluate((element) => {
      const photo = element.getBoundingClientRect();
      const frame = element.parentElement!.getBoundingClientRect();
      return (
        photo.left >= frame.left - 1 &&
        photo.top >= frame.top - 1 &&
        photo.right <= frame.right + 1 &&
        photo.bottom <= frame.bottom + 1
      );
    }),
  ).toBe(true);
}
const password = process.env.SEED_PASSWORD ?? 'DineFlow2026!';
async function signIn(page: Page, role: string) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(`${role}@dineflow.local`);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(
    role === 'admin' ? /\/admin$/ : role === 'kitchen' ? /\/kitchen$/ : /\/cashier$/,
  );
}
async function selectBurger(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start my order' }).click();
  await page.getByRole('button', { name: /Dine in Make yourself/ }).click();
  await page.getByPlaceholder('What are you craving?').fill('Classic Cheeseburger');
  await page.getByRole('button', { name: 'Add Classic Cheeseburger', exact: true }).click();
  await page.getByLabel('Extra cheese').check();
  await page.getByPlaceholder('Special instructions, e.g. no onions').fill('E2E demo · no onions');
  await page.getByRole('button', { name: /Add to order/ }).click();
}
test.beforeAll(async () => {
  await mkdir('outputs/screenshots', { recursive: true });
});
test('Customer → cashier → kitchen → public queue → receipt completes through separate browser sessions', async ({
  browser,
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await selectBurger(page);
  await page.getByRole('link', { name: 'Review order' }).click();
  await expect(page.getByText('Extra cheese', { exact: false }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Continue to checkout' }).click();
  await page.getByRole('button', { name: 'Place my order', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'You’re on the list.' })).toBeVisible();
  const reference = await page.locator('.queue-ticket>small').innerText();
  const number = await page.locator('.queue-ticket>strong').innerText();
  await expect(page.getByText('Your next stop: the cashier.')).toBeVisible();
  const contexts: BrowserContext[] = [];
  try {
    const cashierContext = await browser.newContext();
    contexts.push(cashierContext);
    const cashier = await cashierContext.newPage();
    await signIn(cashier, 'cashier');
    await cashier.getByLabel('Search orders').fill(reference);
    const row = cashier.getByRole('row').filter({ hasText: reference });
    await expect(row).toContainText('PENDING PAYMENT');
    await row.getByRole('button', { name: 'View', exact: true }).click();
    await cashier.getByRole('button', { name: 'Receive cash', exact: true }).click();
    await cashier.getByLabel('Amount received (PHP)').fill('200.00');
    await cashier.getByRole('button', { name: 'Confirm cash received' }).click();
    await expect(cashier.getByRole('dialog').getByText('PAID', { exact: true })).toBeVisible();
    const kitchenContext = await browser.newContext();
    contexts.push(kitchenContext);
    const kitchen = await kitchenContext.newPage();
    await signIn(kitchen, 'kitchen');
    const card = kitchen.locator('.kitchen-card').filter({ hasText: reference });
    await expect(card).toBeVisible();
    await expect(card).toContainText('E2E demo · no onions');
    await card.getByRole('button', { name: 'Start preparing' }).click();
    await expect(card).toContainText('PREPARING');
    await card.getByRole('button', { name: 'Mark Classic Cheeseburger ready' }).click();
    await card.getByRole('button', { name: 'Mark order ready' }).click();
    await expect(card).toContainText('READY');
    const queueContext = await browser.newContext();
    contexts.push(queueContext);
    const queue = await queueContext.newPage();
    await queue.goto('/queue');
    await expect(queue.locator('.queue-ready').getByText(number, { exact: true })).toBeVisible();
    await expect(queue.locator('body')).not.toContainText(reference);
    await queue.screenshot({ path: 'outputs/screenshots/queue.png', fullPage: true });
    await page.getByRole('button', { name: 'View & print receipt' }).click();
    await expect(page.locator('.print-receipt')).toContainText(reference);
    await expect(page.locator('.print-receipt')).toContainText('DEMONSTRATION RECEIPT');
    await expect(page.locator('.print-receipt')).toContainText('Extra cheese');
    await expect(page.locator('.print-receipt')).toContainText('PAID');
    await page.emulateMedia({ media: 'print' });
    await page.screenshot({ path: 'outputs/screenshots/receipt.png', fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    await card.getByRole('button', { name: 'Confirm collection' }).click();
    await expect(card).toHaveCount(0);
    await expect(queue.locator('.queue-ready').getByText(number, { exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    for (const context of contexts) await context.close();
  }
});
test('Welcome and kiosk remain usable at desktop, portrait kiosk, tablet and mobile sizes', async ({
  page,
}) => {
  for (const [width, height] of [
    [1920, 1080],
    [1080, 1920],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Start my order' })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    ).toBe(true);
    await expect(page.locator('.welcome-visual > img')).toHaveAttribute(
      'src',
      /^\/assets\/products\//,
    );
    await expectFullPhoto(page.locator('.welcome-visual > img'));
    await page.screenshot({ path: `outputs/screenshots/welcome-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Start my order' }).click();
    await page.getByRole('button', { name: /Dine in Make yourself/ }).click();
    await expect(page.getByRole('heading', { name: 'Our menu.' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Add Classic Cheeseburger', exact: true }),
    ).toBeAttached();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    ).toBe(true);
    await expectFullPhoto(page.locator('.menu-hero > img'));
    await page.screenshot({ path: `outputs/screenshots/menu-${width}.png`, fullPage: true });
    const pastaCategory = page.getByRole('button', { name: 'Pasta', exact: true });
    await pastaCategory.click();
    await expect(pastaCategory).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.product-image-button')).toHaveCount(6);
    await page.getByRole('button', { name: 'All items', exact: true }).click();
  }
});
test('Administrator management routes load and a product can be created and edited from its form', async ({
  page,
}) => {
  await signIn(page, 'admin');
  await expect(page.getByText('Today’s net sales')).toBeVisible();
  await expect(page.locator('.recharts-area-curve')).toBeVisible();
  await page.screenshot({ path: 'outputs/screenshots/admin-desktop.png', fullPage: true });
  const paths = [
    'orders',
    'menu',
    'categories',
    'modifiers',
    'inventory',
    'recipes',
    'suppliers',
    'promotions',
    'payments',
    'reports',
    'users',
    'kiosks',
    'audit-logs',
    'settings',
  ];
  for (const path of paths) {
    await page.goto(`/admin/${path}`);
    await expect(page.locator('.staff-content h1').first()).toBeVisible();
    await expect(page.locator('.error-panel')).toHaveCount(0);
  }
  await page.goto('/admin/menu');
  await page.getByRole('button', { name: 'Add product', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const name = `E2E product ${Date.now()}`;
  await dialog.getByLabel('Product name', { exact: true }).fill(name);
  await dialog
    .getByLabel('Description', { exact: true })
    .fill('Created by the automated browser test.');
  await dialog.getByLabel('Price (PHP)', { exact: true }).fill('99.00');
  await dialog.getByLabel('Category', { exact: true }).selectOption({ label: 'Burgers' });
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByPlaceholder('Search product…').fill(name);
  await expect(page.getByRole('row').filter({ hasText: name })).toBeVisible();
  await page.getByRole('button', { name: `Edit ${name}`, exact: true }).click();
  await page.getByRole('dialog').getByLabel('Price (PHP)', { exact: true }).fill('109.00');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('₱109.00');
});
test('Cashier and kitchen accounts cannot enter administrator pages', async ({ browser }) => {
  for (const role of ['cashier', 'kitchen']) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await signIn(page, role);
      await page.goto('/admin/users');
      await expect(
        page.getByRole('heading', { name: 'This area needs a different role' }),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  }
});

test('All 54 distinct real product photos and mobile combo checkout work without credit links', async ({
  page,
  request,
}) => {
  const catalogResponse = await request.get('/api/products');
  expect(catalogResponse.ok()).toBe(true);
  const catalog = (await catalogResponse.json()).data.filter((p: { imageUrl: string }) =>
    p.imageUrl.startsWith('/assets/products/'),
  ) as { id: string; name: string; imageUrl: string }[];
  expect(catalog).toHaveLength(54);
  await page.goto('/');
  await expect(page.getByRole('link', { name: /photo credits/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start my order' }).click();
  await page.getByRole('button', { name: /Dine in Make yourself/ }).click();
  await expect(page.getByRole('link', { name: /photo credits/i })).toHaveCount(0);
  test.setTimeout(120000);
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const product of catalog) {
      const image = page
        .locator('.product-image-button img')
        .filter({ visible: true })
        .and(page.getByRole('img', { name: product.name, exact: true }));
      await image.scrollIntoViewIfNeeded();
      await expect(image).toHaveAttribute('srcset', /320\.webp 320w/);
      await expectFullPhoto(image);
      if (product.imageUrl.endsWith('/ube-soft-serve.webp')) {
        await expect(image).toHaveAttribute('srcset', /ube-soft-serve\.webp 640w/);
        await expect(image).not.toHaveAttribute('srcset', /960w/);
      }
      await expect
        .poll(() =>
          image.evaluate(
            (element: HTMLImageElement) =>
              element.complete &&
              element.naturalWidth > 0 &&
              element.currentSrc.includes('/assets/products/'),
          ),
        )
        .toBe(true);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByPlaceholder('What are you craving?').fill('Nuggets & Fries Combo');
  await page.getByRole('button', { name: 'Add Nuggets & Fries Combo', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('link', { name: /photo credits/i })).toHaveCount(0);
  await expect(dialog).toContainText('Six nuggets');
  const photo = dialog.locator('.customize-overview > img');
  await expectFullPhoto(photo);
  expect(
    await photo.evaluate(
      (element) =>
        element.getBoundingClientRect().width /
        element.parentElement!.getBoundingClientRect().width,
    ),
  ).toBeGreaterThan(0.95);
  await dialog.getByRole('radio', { name: /Mango Cooler/ }).check();
  await expect(dialog.getByRole('button', { name: /Add to order/ })).toContainText('249.00');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await page.screenshot({ path: 'outputs/screenshots/new-combo-mobile.png', fullPage: true });
  await dialog.getByRole('button', { name: /Add to order/ }).click();
  await page.getByRole('link', { name: 'Review order' }).click();
  await expect(page.locator('main')).toContainText('Nuggets & Fries Combo');
  await expect(page.locator('main')).toContainText('Mango Cooler');
  await page.getByRole('link', { name: 'Continue to checkout' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout.', exact: true })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Place my order', exact: true })).toBeEnabled();
  await expect(page.locator('main')).toContainText('249.00');
  await page.goto('/photo-credits#nuggets-fries-combo');
  await expect(page).toHaveURL(/\/kiosk$/);
  await expect(page.locator('.product-image-button')).not.toHaveCount(0);
  await expect(page.getByRole('link', { name: /photo credits/i })).toHaveCount(0);
});
