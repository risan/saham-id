import { expect, test } from './fixtures.js';

// Points at a part of the chart and gives the date of the tooltip there.
async function dateAt(page, chart, share) {
  const box = await page.locator(`${chart} .u-over`).boundingBox();

  await page.mouse.move(box.x + box.width * share, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width * share + 1, box.y + box.height / 2);

  return page.locator('.tip-date:visible').textContent();
}

async function drag(page, chart, from, to) {
  const box = await page.locator(`${chart} .u-over`).boundingBox();

  await page.mouse.move(box.x + box.width * from, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, box.y + 40, { steps: 8 });
  await page.mouse.up();
}

async function expectZoomAndReset(page, chart) {
  const reset = page.locator('#zoom-reset');

  await page.locator(chart).scrollIntoViewIfNeeded();
  await expect(page.locator(`${chart} .u-over`)).toBeVisible();
  await expect(reset).toBeHidden();

  const before = await dateAt(page, chart, 0.1);

  await drag(page, chart, 0.5, 0.8);
  await expect(reset).toBeVisible();
  expect(await dateAt(page, chart, 0.1)).not.toBe(before);
  await reset.click();
  await expect(reset).toBeHidden();
  expect(await dateAt(page, chart, 0.1)).toBe(before);
}

test('a drag zooms the chart of a stock, and the button resets it', async ({ page }) => {
  await page.goto('/saham/BBCA/');
  await expectZoomAndReset(page, '#price-chart');
});

test('a drag zooms the comparison, and the button resets it', async ({ page }) => {
  await page.goto('/compare/?items=BBCA,BBRI');
  await expectZoomAndReset(page, '#compare-chart');
});
