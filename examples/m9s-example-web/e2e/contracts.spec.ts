// SPDX-License-Identifier: Apache-2.0
import { expect, test } from '@playwright/test';

test.describe('contracts inspector', () => {
  test.skip(process.env.RUN_E2E !== '1', 'set RUN_E2E=1 with the web server on :5173');

  test('runs on demand and can be run again without backend services', async ({ page }) => {
    await page.goto('/contracts');

    await expect(page.getByRole('heading', { name: 'Contracts inspector' })).toBeVisible();
    await expect(page.getByTestId('contracts-empty')).toBeVisible();
    await expect(page.getByTestId('contracts-solid')).toHaveCount(0);

    const run = page.getByRole('button', { name: 'Run demos' });
    await run.click();

    const solid = page.getByTestId('contracts-solid');
    const api = page.getByTestId('contracts-api');
    await expect(solid).toBeVisible();
    await expect(solid).toContainText('embedding');
    await expect(solid).toContainText('persisted:2');
    await expect(api).toContainText('nats://demo-nats:4222');
    await expect(api).toContainText('/api/v1/demo/events');
    await expect(api).toContainText('65536');
    await expect(page.getByText('Fresh in-memory snapshot returned.')).toBeVisible();
    await page.locator('summary').click();
    const raw = page.getByLabel('Raw JSON result');
    await expect(raw).toBeVisible();
    const first = JSON.parse(await raw.innerText());
    expect(first.solid).toMatchObject({
      closed: true, ids: ['first', 'middle'], fullReadIds: ['first', 'middle'], lateListenerCalls: 0,
    });

    const response = page.waitForResponse((res) =>
      res.request().method() === 'POST' && new URL(res.url()).pathname === '/contracts');
    await run.click();
    expect(await (await response).json()).toMatchObject({ type: 'success', status: 200 });
    await expect(run).toBeEnabled();
    await expect(page.getByText('Fresh in-memory snapshot returned.')).toBeVisible();
    await expect(raw).toBeVisible();
    await expect(raw).toHaveText(JSON.stringify(first, null, 2));
  });

});

test.describe('mobile contracts inspector', () => {
  test.skip(process.env.RUN_E2E !== '1', 'set RUN_E2E=1 with the web server on :5173');
  test.use({ locale: 'ru', viewport: { width: 375, height: 812 } });

  test('keeps the negotiated language after submitting on a narrow screen', async ({ page }) => {
    await page.goto('/contracts');
    await page.getByRole('button', { name: 'Запустить демо' }).click();
    await expect(page.getByRole('heading', { name: 'Сравнение способов чтения' })).toBeVisible();
    await expect(page.getByTestId('contracts-api')).toContainText('POST /api/v1/demo/events');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
