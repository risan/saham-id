import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { canonicalCode, fixEpsUnit } from './data.js';

test('renamed shares retain old datasets in one canonical record and redirect every old URL', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'stock-rename-'));

  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const files = {
    'data/idx/stocks.csv': 'code,name,status\nOLD,Company,delisted\nMIDDLE,Company,delisted\nNEW,Company,active\n',
    'data/stock-codes.csv': 'code,first_published,current_code\nOLD,2020-01-01,MIDDLE\nMIDDLE,2021-01-01,NEW\nNEW,2022-01-01,NEW\n',
    'data/idx/prices/OLD.csv': 'date,close,volume,listed_shares\n2020-01-02,10,100,10\n2021-01-04,11,100,10\n',
    'data/idx/prices/MIDDLE.csv': 'date,close,volume\n2021-01-04,12,100\n',
    'data/idx/prices/NEW.csv': 'date,open,close,previous,volume,listed_shares\n2021-01-04,0,13,10,100,100000\n2022-01-03,15,14,6.5,100,100000\n',
    'data/indices/ihsg.csv': 'date,value\n2020-01-02,1\n2021-01-04,1\n2022-01-03,1\n',
    'data/corporate-actions/dividends/OLD.csv': 'ex_date,amount,currency,source\n2021-01-04,1,IDR,idx\n',
    'data/corporate-actions/dividends/NEW.csv': 'ex_date,amount,currency,source\n2021-01-04,2,IDR,idx\n',
    'data/financials/OLD.csv': 'period_end,period,currency,net_profit,total_equity,eps\n2020-12-31,FY,IDR,100,1000,0.01\n',
    'data/shareholders/investor-types/OLD.csv': 'date,local_total,foreign_total\n2020-12-31,100,200\n',
  };

  for (const [file, contents] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), contents);
  }

  const dataModule = new URL('./data.js', import.meta.url).href;
  const codesModule = new URL('../pages/stock-codes.json.js', import.meta.url).href;
  const workerModule = new URL('../worker.js', import.meta.url).href;
  const output = execFileSync(process.execPath, ['--input-type=module'], {
    cwd: root,
    encoding: 'utf8',
    input: `
      import { allStocks } from ${JSON.stringify(dataModule)};
      import { GET } from ${JSON.stringify(codesModule)};
      import worker from ${JSON.stringify(workerModule)};
      const stocks = allStocks();
      const codes = await GET().json();
      const env = { ASSETS: { fetch: async () => Response.json(codes) } };
      const redirects = [];
      for (const route of ['/saham/OLD/', '/en/saham/OLD/', '/api/stocks/OLD.json', '/csv/prices/OLD.csv']) {
        const response = await worker.fetch(new Request('http://localhost' + route), env);
        redirects.push([response.status, response.headers.get('Location')]);
      }
      console.log(JSON.stringify({ stocks, codes, redirects }));
    `,
  });
  const { stocks, codes, redirects } = JSON.parse(output);

  assert.deepEqual(stocks.map((stock) => stock.code), ['NEW']);
  assert.deepEqual(stocks[0].history.map((row) => [row.date, row.close]), [
    ['2020-01-02', 10], ['2021-01-04', 13], ['2022-01-03', 14],
  ]);
  assert.equal(stocks[0].dividends[0].amount, 2);
  assert.deepEqual(stocks[0].history.map((row) => row.open), [null, null, 15]);
  // Only an old annual report, so EPS is that year's profit per share of today.
  assert.deepEqual([stocks[0].eps_ttm, stocks[0].eps_currency], [0.001, 'IDR']);
  // A dividend of 2 on a price of 10, then a rights issue that halves the reference price.
  assert.equal(stocks[0].history[0].adj_close, 4);
  assert.equal('previous' in stocks[0].history[0], false);
  assert.equal(stocks[0].financials[0].net_profit, 100);
  // Filed in thousands: 10 per share of the 10 shares of that time.
  assert.equal(stocks[0].financials[0].eps, 10);
  assert.equal(stocks[0].investor_types[0].local_total, 100);
  assert.deepEqual(codes, { OLD: 'NEW', MIDDLE: 'NEW' });
  assert.deepEqual(redirects, [
    [301, '/saham/NEW/'], [301, '/en/saham/NEW/'],
    [301, '/api/stocks/NEW.json'], [301, '/csv/prices/NEW.csv'],
  ]);
});

test('alias cycles fail instead of publishing redirect loops', () => {
  assert.throws(() => canonicalCode('OLD', [
    { code: 'OLD', current_code: 'NEW' }, { code: 'NEW', current_code: 'OLD' },
  ]), /alias cycle/);
});

test('fixEpsUnit corrects an EPS that is off by a power of 1,000, and no other one', () => {
  const eps = (value, net_profit, listedShares) => fixEpsUnit({ eps: value, net_profit }, listedShares).eps;

  assert.equal(eps(0.1809, 110747285000, 612248000), 180.9);
  assert.equal(eps(-480, -195000000, 407000000000), -0.00048);
  assert.equal(eps(-0.00048, -195000000, 407000000000), -0.00048);
  // A factor of 100 is not a unit of thousands, and neither is a 1:40 reverse split.
  assert.equal(eps(0.0948, 9480, 1000), 0.0948);
  assert.equal(eps(8, 1000000, 5000), 8);
  assert.equal(eps(null, 1000000, 2000), null);
  assert.equal(eps(5, null, 2000), 5);
  assert.equal(eps(5, 0, 2000), 5);
});
