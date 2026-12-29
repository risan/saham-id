import { readFile } from 'node:fs/promises';
import { PHONE, expect, test } from './fixtures.js';

const rows = (page) => page.locator('.tbl tbody tr');
const codes = (page) => page.locator('tbody .item-line a').allTextContents();
const head = (page) => page.locator('.tbl thead');

test('a link of the old site restores the search, the filters and the sorting', async ({ page, open }) => {
  await open('/?q=bank&board=Utama&sector=Keuangan&sort=market_value&dir=desc');
  await expect(page.locator('#q')).toHaveValue('bank');
  await expect(page.locator('.toolbar .seg').first().locator('[aria-pressed="true"]')).toHaveText('Utama');
  await expect(page.locator('.strip-item[aria-pressed="true"]')).toContainText('Keuangan');
  await expect(page.locator('th[aria-sort="descending"]')).toHaveCount(1);
  expect(await codes(page)).toContain('BBCA');
});

test('a picked stock is the only one in the list and in the figures of the sectors', async ({ page, open }) => {
  await open();
  await page.locator('#q').fill('BBCA');
  await page.locator('.stock-option').first().click();
  await expect(page).toHaveURL('/?stock=BBCA');
  await expect(page.locator('#count')).toHaveText('1 saham');
  await expect(page.locator('.strip-item', { hasText: 'Keuangan' }).locator('.strip-count')).toHaveText('1');
  await expect(page.locator('.strip-item', { hasText: 'Energi' }).locator('.strip-count')).toHaveText('0');
});

test('the columns that a reader chose stay, and the CSV has them', async ({ page, open }) => {
  await open('/?sector=Energi');
  await page.locator('#columns-btn').click();
  await page.locator('.columns-pop').getByLabel('ROE', { exact: true }).click();
  await page.locator('.columns-pop').getByLabel('Papan', { exact: true }).click();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(head(page)).toContainText(/papan/i);
  await expect(head(page)).not.toContainText(/roe/i);
  // The columns that nobody chose keep following the width.
  await expect(head(page)).toContainText(/volume/i);
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(head(page)).not.toContainText(/volume/i);
  await expect(head(page)).toContainText(/papan/i);

  const waiting = page.waitForEvent('download');

  await page.locator('#export').click();

  const lines = (await readFile(await (await waiting).path(), 'utf8')).trim().split('\n');
  const count = Number((await page.locator('#count').textContent()).match(/\d+/)[0]);

  expect(lines).toHaveLength(count + 1);
  expect(count).toBeGreaterThan(await rows(page).count());
  expect(lines[0]).toMatch(/^code,name,close,.*board/);
  expect(lines[0]).not.toContain('roe');
});

test('ticked stocks open in the comparison, also when the click is beside the box', async ({ page, open }) => {
  await open();
  await rows(page)
    .nth(0)
    .locator('.c-compare')
    .click({ position: { x: 2, y: 4 } });
  await rows(page).nth(1).locator('.compare-checkbox').check();

  const picked = (await codes(page)).slice(0, 2);

  await page.locator('.compare-actions a').click();
  await expect(page).toHaveURL(
    (url) => url.pathname === '/compare/' && url.searchParams.get('items') === picked.join(','),
  );
});

test('the chart of a year goes the same way as the return next to it', async ({ page, open }) => {
  await open('/?sort=return_1y&dir=desc', PHONE);

  await expect(page.locator('.card-main svg').first()).toBeVisible();

  const series = await (await page.request.get('/sparklines.json')).json();

  const cards = await rows(page)
    .filter({ has: page.locator('.card-main svg') })
    .all();

  expect(cards.length).toBeGreaterThan(10);

  for (const row of cards) {
    const code = await row.locator('.item-line a').textContent();
    const shown = Number(
      (await row.locator('.card-main b').textContent()).replace(/[.+%]/g, '').replace('−', '-').replace(',', '.'),
    );
    const line = series[code]['1y'];

    expect(Math.abs((line.at(-1) / line[0] - 1) * 100 - shown), code).toBeLessThan(0.02);

    // The line starts at the dashed level and ends at the dot; a lower number is higher on the screen.
    const start = Number(await row.locator('.card-main .sparkline-start').getAttribute('y1'));
    const end = Number(await row.locator('.card-main circle').getAttribute('cy'));

    expect(Math.sign(start - end), code).toBe(Math.sign(shown));
  }
});

test('the English page has its own texts', async ({ page, open }) => {
  await open('/en/?stock=BBCA');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#count')).toHaveText('1 stock');
  await expect(page.locator('#columns-btn')).toHaveText('Columns');
});

test('words typed before the scripts start are searched', async ({ page }) => {
  let start;
  const held = new Promise((resolve) => {
    start = resolve;
  });

  await page.route('**/_astro/*.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(rows(page)).toHaveCount(50);
  await page.locator('#q').fill('BBCA');
  start();
  await expect(page).toHaveURL('/?q=BBCA');
  await expect(rows(page).first()).toContainText('BBCA');
});

test('each language has its own picture for shared links', async ({ page, request }) => {
  for (const [path, picture] of [
    ['/', '/og-id.png'],
    ['/en/', '/og.png'],
  ]) {
    await page.goto(path);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', new RegExp(`${picture}$`));
    expect((await request.get(picture)).ok()).toBe(true);
  }
});
