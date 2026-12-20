import assert from 'node:assert/strict';
import test from 'node:test';
import { computeRatios } from './ratios.js';

test('computeRatios calculates TTM EPS, P/E, P/B, and ROE for IDR cumulative quarterly reports', () => {
  const financials = [
    { period_end: '2025-09-30', period: 'Q3', currency: 'IDR', net_profit: 43397415000000, total_equity: 276635408000000, eps: 352 },
    { period_end: '2025-12-31', period: 'FY', currency: 'IDR', net_profit: 57537287000000, total_equity: 281687555000000, eps: 467 },
    { period_end: '2026-09-30', period: 'Q3', currency: 'IDR', net_profit: 45215827000000, total_equity: 283661035000000, eps: 368 },
  ];

  const ratios = computeRatios({ financials, close: 5975, listedShares: 123275050000 });
  const expectedEpsTtm = 368 + 467 - 352;
  const expectedProfitTtm = 45215827000000 + 57537287000000 - 43397415000000;

  assert.equal(ratios.eps_ttm, expectedEpsTtm);
  assert.equal(ratios.pe_ratio, Number((5975 / expectedEpsTtm).toFixed(4)));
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
  assert.equal(ratios.roe, 0.2);
});
