import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

// Browser contract fixtures only. Provider verification, inventory and money invariants
// are exercised separately through the actual API in tests/paymongo.test.ts.
async function setupHostedFixture(
  page: Page,
  baseURL: string,
  approved: boolean,
  unsafeUrl = false,
) {
  const products = (await (await page.request.get(baseURL + '/api/products')).json()).data;
  const product = products.find((p: { name: string }) => p.name === 'Classic Cheeseburger');
  expect(product).toBeTruthy();
  const attempts: string[] = [];
  let order: any,
    token = '',
    sessionRequests = 0,
    statusRequests = 0;
  await page.route('**/api/settings', async (route) => {
    const response = await route.fetch(),
      result = await response.json();
    await route.fulfill({
      response,
      json: {
        ...result,
        data: {
          ...result.data,
          paymentMode: 'paymongo_test',
          paymentMethods: ['CASH', 'GCASH', 'MAYA', 'CARD', 'QRPH'],
        },
      },
    });
  });
  await page.route('**/api/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const body = route.request().postDataJSON();
    token = body.accessToken;
    attempts.push(body.idempotencyKey);
    expect(body.paymentMethod).toBe('GCASH');
    expect(body.expectedTotal).toBeGreaterThan(0);
    order = {
      id: 'payment-browser-fixture',
      reference: 'DF-UI-PAYMENT-0001',
      queueNumber: 901,
      dining: body.dining,
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      paymentMethod: body.paymentMethod,
      subtotal: body.expectedTotal,
      total: body.expectedTotal,
      tax: 0,
      discount: 0,
      refunded: 0,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 900000).toISOString(),
      items: [
        {
          id: 'payment-ui-item',
          productId: product.id,
          name: product.name,
          imageUrl: product.imageUrl,
          unitPrice: body.expectedTotal,
          quantity: 1,
          lineTotal: body.expectedTotal,
          stationName: 'Kitchen',
          instructions: '',
          ready: false,
          modifiers: [],
        },
      ],
      payments: [
        {
          id: 'payment-ui-record',
          method: body.paymentMethod,
          amount: body.expectedTotal,
          received: 0,
          change: 0,
          status: 'PENDING',
          gateway: 'paymongo_test',
          checkoutState: 'NONE',
        },
      ],
      refunds: [],
      history: [],
    };
    await route.fulfill({ status: 201, json: { data: order } });
  });
  await page.route('**/api/orders/payment-browser-fixture', async (route) => {
    await route.fulfill({ json: { data: order } });
  });
  await page.route('**/api/orders/payment-browser-fixture/payment-session', async (route) => {
    expect(route.request().headers().authorization).toBe('Bearer ' + token);
    sessionRequests++;
    expect(route.request().postData()).toBeNull();
    order.payments[0].checkoutState = 'READY';
    await route.fulfill({
      json: {
        data: {
          checkoutUrl: unsafeUrl
            ? 'https://checkout.paymongo.com.attacker.example/steal'
            : 'https://checkout.paymongo.com/cs_browserfixture#test',
        },
      },
    });
  });
  await page.route('**/api/orders/payment-browser-fixture/payment-status', async (route) => {
    expect(route.request().headers().authorization).toBe('Bearer ' + token);
    statusRequests++;
    if (approved) {
      order.paymentStatus = 'PAID';
      order.status = 'QUEUED';
      order.payments[0].status = 'PAID';
    }
    await route.fulfill({ json: { data: order } });
  });
  await page.route('https://checkout.paymongo.com/**', async (route) => {
    const suffix = approved ? 'return' : 'cancelled';
    await route.fulfill({
      contentType: 'text/html',
      body: `<html><body><h1>Provider test fixture</h1><a href="${baseURL}/kiosk/confirmation?payment=${suffix}">Return to DineFlow</a></body></html>`,
    });
  });
  return {
    counts: () => ({ sessionRequests, statusRequests }),
    token: () => token,
    attempts: () => attempts,
  };
}
async function chooseWallet(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start my order' }).click();
  await page.getByRole('button', { name: /Dine in Make yourself/ }).click();
  await page.getByPlaceholder('What are you craving?').fill('Classic Cheeseburger');
  await page.getByRole('button', { name: 'Add Classic Cheeseburger', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Add to order/ })
    .click();
  await page.getByRole('link', { name: 'Review order' }).click();
  await page.getByRole('link', { name: 'Continue to checkout' }).click();
  await expect(page.getByRole('radio', { name: /Credit \/ Debit card/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Maya/ })).toBeVisible();
  await page.getByRole('radio', { name: /GCash/ }).check();
  await expect(page.getByText('PayMongo test checkout', { exact: true })).toBeVisible();
}

test('Hosted wallet checkout returns to the saved order and waits for server payment confirmation', async ({
  page,
  baseURL,
}) => {
  const fixture = await setupHostedFixture(page, baseURL!, true);
  await chooseWallet(page);
  const button = page.getByRole('button', { name: 'Continue to secure payment' });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page).toHaveURL(/^https:\/\/checkout\.paymongo\.com\/cs_browserfixture/);
  expect(page.url()).not.toContain(fixture.token());
  await page.getByRole('link', { name: 'Return to DineFlow' }).click();
  await expect(page.getByText('DF-UI-PAYMENT-0001', { exact: true })).toBeVisible();
  await expect(page.locator('.queue-ticket')).toContainText('PAID');
  await expect(page.getByText('Watch the order board for your number.')).toBeVisible();
  expect(fixture.counts().sessionRequests).toBe(1);
  expect(fixture.counts().statusRequests).toBe(1);
  await mkdir('outputs/screenshots/payments', { recursive: true });
  await page.screenshot({ path: 'outputs/screenshots/payments/hosted-return.png', fullPage: true });
});

test('Cancelled wallet checkout stays unpaid and offers the existing order payment again on mobile', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await setupHostedFixture(page, baseURL!, false);
  await chooseWallet(page);
  await page.getByRole('button', { name: 'Continue to secure payment' }).click();
  await expect(page).toHaveURL(/^https:\/\/checkout\.paymongo\.com\//);
  await page.getByRole('link', { name: 'Return to DineFlow' }).click();
  await expect(page.locator('.queue-ticket')).toContainText('PENDING');
  await expect(
    page.getByRole('button', { name: 'Continue to payment', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Watch the order board for your number.')).toHaveCount(0);
  expect(fixture.counts().sessionRequests).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await mkdir('outputs/screenshots/payments', { recursive: true });
  await page.screenshot({
    path: 'outputs/screenshots/payments/hosted-cancel-mobile.png',
    fullPage: true,
  });
});

test('A checkout URL on an unrelated host is rejected before navigation', async ({
  page,
  baseURL,
}) => {
  await setupHostedFixture(page, baseURL!, false, true);
  await chooseWallet(page);
  await page.getByRole('button', { name: 'Continue to secure payment' }).click();
  await expect(page).toHaveURL(/\/kiosk\/confirmation$/);
  await expect(
    page.getByText('The payment page could not be verified. Please contact the cashier.', {
      exact: true,
    }),
  ).toBeVisible();
  expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
});

test('A later identical purchase gets a new checkout key after the first order was received', async ({
  page,
  baseURL,
}) => {
  const fixture = await setupHostedFixture(page, baseURL!, true);
  await chooseWallet(page);
  await page.getByRole('button', { name: 'Continue to secure payment' }).click();
  await expect(page).toHaveURL(/^https:\/\/checkout\.paymongo\.com\//);
  await page.getByRole('link', { name: 'Return to DineFlow' }).click();
  await expect(page.locator('.queue-ticket')).toContainText('PAID');
  await page.getByRole('button', { name: 'Back to welcome', exact: true }).click();
  await chooseWallet(page);
  await page.getByRole('button', { name: 'Continue to secure payment' }).click();
  await expect(page).toHaveURL(/^https:\/\/checkout\.paymongo\.com\//);
  expect(fixture.attempts()).toHaveLength(2);
  expect(fixture.attempts()[0]).not.toBe(fixture.attempts()[1]);
});
