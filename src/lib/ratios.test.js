import assert from 'node:assert/strict';
import test from 'node:test';
import { readFinancials, readIdxHistory, readTable } from './data.js';
import { computeRatios } from './ratios.js';

test('computeRatios calculates TTM EPS, P/E, P/B, and ROE for IDR cumulative quarterly reports', () => {
  const financials = [
    { period_end: '2025-09-30', period: 'Q3', currency: 'IDR', net_profit: 43397415000000, total_equity: 276635408000000, eps: 352 },
    { period_end: '2025-12-31', period: 'FY', currency: 'IDR', net_profit: 57537287000000, total_equity: 281687555000000, eps: 467 },
    { period_end: '2026-09-30', period: 'Q3', currency: 'IDR', net_profit: 45215827000000, total_equity: 283661035000000, eps: 368 },
  ];

  const ratios = computeRatios({ financials, close: 5975, listedShares: 123275050000 });
  const expectedProfitTtm = 45215827000000 + 57537287000000 - 43397415000000;

  assert.equal(ratios.eps_ttm, Number((expectedProfitTtm / 123275050000).toFixed(6)));
  assert.equal(ratios.pe_ratio, Number(((5975 * 123275050000) / expectedProfitTtm).toFixed(4)));
  assert.equal(ratios.pb_ratio, Number((5975 / Number((283661035000000 / 123275050000).toFixed(4))).toFixed(4)));
  assert.equal(ratios.roe, Number((expectedProfitTtm / 283661035000000).toFixed(6)));
});

test('computeRatios returns null for P/E and P/B when reporting currency is not IDR', () => {
  const ratios = computeRatios({
    financials: [
      { period_end: '2025-12-31', period: 'FY', currency: 'USD', net_profit: 100000000, total_equity: 500000000, eps: 0.1 },
    ],
    close: 1500,
    listedShares: 1000000000,
  });

  assert.equal(ratios.pe_ratio, null);
  assert.equal(ratios.pb_ratio, null);
  assert.equal(ratios.eps_ttm, 0.1);
  assert.equal(ratios.roe, 0.2);
});

test('computeRatios keeps the earnings of a new currency while the balance sheet is in the old one', () => {
  const financials = [
    { period_end: '2024-12-31', period: 'FY', currency: 'IDR', net_profit: 100000, total_equity: 500000 },
    { period_end: '2025-12-31', period: 'FY', currency: 'USD', net_profit: 100000, total_equity: '' },
  ];
  const toUsd = computeRatios({ financials, close: 1500, listedShares: 1000 });

  assert.equal(toUsd.currency, 'USD');
  assert.equal(toUsd.eps_ttm, 100);
  assert.equal(toUsd.pe_ratio, null);
  assert.equal(toUsd.pb_ratio, 3);
  assert.equal(toUsd.roe, null);

  const toIdr = computeRatios({
    financials: [{ ...financials[0], currency: 'USD' }, { ...financials[1], currency: 'IDR' }],
    close: 1500,
    listedShares: 1000,
  });

  assert.equal(toIdr.pe_ratio, 15);
  assert.equal(toIdr.pb_ratio, null);
  assert.equal(toIdr.roe, null);
});

const profits = (...reports) => computeRatios({
  financials: reports.map(([period_end, period, net_profit]) => ({
    period_end, period, currency: 'IDR', net_profit, total_equity: 9000,
  })),
  close: 100,
  listedShares: 1000,
});

test('computeRatios has no TTM figures without the same quarter one year earlier', () => {
  // AMIN changed its year end: the Q3 of a year ago ended in another month.
  const otherMonth = profits(['2025-10-31', 'Q3', 200], ['2026-01-31', 'FY', 250], ['2026-09-30', 'Q3', 280]);
  // SUPA has no quarters of last year, so last year's total is not the last four quarters.
  const noQuarter = profits(['2025-12-31', 'FY', 99], ['2026-09-30', 'Q3', 299]);
  const noYear = profits(['2025-09-30', 'Q3', 100], ['2026-09-30', 'Q3', 299]);

  for (const ratios of [otherMonth, noQuarter, noYear]) {
    assert.deepEqual([ratios.net_profit_ttm, ratios.eps_ttm, ratios.pe_ratio, ratios.roe], [null, null, null, null]);
    assert.ok(ratios.pb_ratio > 0);
  }

  assert.equal(profits(['2025-09-28', 'Q3', 100], ['2025-12-31', 'FY', 150], ['2026-09-30', 'Q3', 299]).net_profit_ttm, 349);
});

test('computeRatios ignores the reported EPS, whose unit differs between filings', () => {
  const ratios = computeRatios({
    financials: [
      { period_end: '2025-09-30', period: 'Q3', currency: 'IDR', net_profit: 1600, total_equity: 9000, eps: 83.5 },
      { period_end: '2025-12-31', period: 'FY', currency: 'IDR', net_profit: 2400, total_equity: 9500, eps: 125.24 },
      { period_end: '2026-09-30', period: 'Q3', currency: 'IDR', net_profit: 2200, total_equity: 9700, eps: 0.1118 },
    ],
    close: 100,
    listedShares: 1000,
  });

  assert.equal(ratios.eps_ttm, 3);
  assert.equal(ratios.pe_ratio, 33.3333);
});

test('computeRatios takes the fiscal year that ended before the quarter, also when it ends in March', () => {
  const report = (period_end, period, net_profit) => ({
    period_end, period, currency: 'IDR', net_profit, total_equity: 9000,
  });
  const ratios = computeRatios({
    financials: [
      report('2025-09-30', 'Q2', 100),
      report('2026-03-31', 'FY', 500),
      report('2026-09-30', 'Q2', 150),
      report('2027-03-31', 'FY', 800),
      report('2027-09-30', 'Q2', 200),
    ],
    close: 100,
    listedShares: 1000,
  });

  assert.equal(ratios.net_profit_ttm, 200 + 800 - 150);
});

test('computeRatios suppresses P/E when trailing profit is negative', () => {
  const ratios = computeRatios({
    financials: [
      { period_end: '2026-12-31', period: 'FY', currency: 'IDR', net_profit: -17098565000, total_equity: 360110015000, eps: 105 },
    ],
    close: 390,
    listedShares: 348386472,
  });

  assert.equal(ratios.pe_ratio, null);
  assert.equal(ratios.eps_ttm, Number((-17098565000 / 348386472).toFixed(6)));
  assert.ok(ratios.roe < 0);
});

test('computeRatios does not publish positive P/E for generated loss-making fundamentals', () => {
  const stocks = readTable('data/idx/stocks.csv');

  for (const code of ['ASBI', 'ABBA', 'ARTA', 'ASPI']) {
    const stock = stocks.find((row) => row.code === code);
    const close = readIdxHistory(code).at(-1)?.close ?? 1;
    const ratios = computeRatios({
      financials: readFinancials(code),
      close,
      listedShares: stock?.listed_shares ?? null,
    });

    assert.ok(ratios.net_profit_ttm < 0, `${code} should retain its negative TTM profit`);
    assert.equal(ratios.pe_ratio, null, `${code} should not show P/E with a trailing loss`);
  }
});

test('computeRatios returns null price ratios for a non-finite share price', () => {
  const ratios = computeRatios({
    financials: [
      { period_end: '2025-12-31', period: 'FY', currency: 'IDR', net_profit: 500, total_equity: 1000, eps: 10 },
    ],
    close: Number.POSITIVE_INFINITY,
    listedShares: 100,
  });

  assert.equal(ratios.pe_ratio, null);
  assert.equal(ratios.pb_ratio, null);
});
