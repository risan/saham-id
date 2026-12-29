import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { canonicalCode } from './data.js';

test('renamed shares retain old datasets in one canonical record and redirect every old URL', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'stock-rename-'));

  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const files = {
    'data/idx/stocks.csv': 'code,name,status\nOLD,Company,delisted\nMIDDLE,Company,delisted\nNEW,Company,active\n',
    'data/stock-codes.csv': 'code,first_published,current_code\nOLD,2020-01-01,MIDDLE\nMIDDLE,2021-01-01,NEW\nNEW,2022-01-01,NEW\n',
    'data/idx/prices/OLD.csv': 'date,close,volume\n2020-01-02,10,100\n2021-01-04,11,100\n',
    'data/idx/prices/MIDDLE.csv': 'date,close,volume\n2021-01-04,12,100\n',
    'data/idx/prices/NEW.csv': 'date,open,close,volume\n2021-01-04,0,13,100\n2022-01-03,15,14,100\n',
    'data/corporate-actions/dividends/OLD.csv': 'ex_date,amount,currency,source\n2021-01-04,1,IDR,idx\n',
    'data/corporate-actions/dividends/NEW.csv': 'ex_date,amount,currency,source\n2021-01-04,2,IDR,idx\n',
    'data/financials/OLD.csv': 'period_end,period,currency,net_profit,total_equity\n2020-12-31,FY,IDR,100,1000\n',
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
  assert.equal(stocks[0].history[0].adj_close, 8);
  assert.equal(stocks[0].financials[0].net_profit, 100);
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
