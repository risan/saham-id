import { subtractCalendarMonths } from './sparkline.js';

const num = (value) => {
  if (value === '' || value === null || value === undefined) {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const round = (value, digits) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

const yearOf = (periodEnd) => (periodEnd ? Number(periodEnd.slice(0, 4)) : null);

function findPeriod(reports, year, period) {
  return reports.find((row) => yearOf(row.period_end) === year && row.period === period) ?? null;
}

// IDX quarterly figures are year-to-date cumulative (Q1=3m, Q2=6m, Q3=9m, FY=12m).
// TTM = latest quarter + the last full year before it - the same quarter one year earlier.
// A fiscal year does not have to end in December.
function computeTtm(reports, field) {
  const withField = reports.filter((row) => row[field] !== null && row.period_end);

  if (withField.length === 0) {
    return { value: null, period_end: null, currency: null };
  }

  const latest = withField.at(-1);
  const currency = latest.currency || 'IDR';

  if (latest.period === 'FY') {
    return { value: latest[field], period_end: latest.period_end, currency };
  }

  const latestYear = yearOf(latest.period_end);
  const yearBefore = subtractCalendarMonths(latest.period_end, 12);
  const prevFy = withField.findLast(
    (row) => row.period === 'FY' && row.period_end < latest.period_end && row.period_end > yearBefore,
  );
  const prevSameQ = findPeriod(withField, latestYear - 1, latest.period);

  if (prevFy && prevSameQ && (prevFy.currency || 'IDR') === currency && (prevSameQ.currency || 'IDR') === currency) {
    return {
      value: round(latest[field] + prevFy[field] - prevSameQ[field], 4),
      period_end: latest.period_end,
      currency,
    };
  }

  // Fall back to the most recent annual report when prior-year same quarter is missing.
  const latestFy = [...withField].reverse().find((row) => row.period === 'FY');

  if (latestFy) {
    return { value: latestFy[field], period_end: latestFy.period_end, currency: latestFy.currency || 'IDR' };
  }

  return { value: null, period_end: null, currency };
}

export function computeRatios({ financials = [], close = null, listedShares = null }) {
  const normalized = financials
    .map((row) => ({
      period_end: row.period_end,
      period: row.period,
      currency: (row.currency || 'IDR').toUpperCase(),
      revenue: num(row.revenue),
      net_profit: num(row.net_profit),
      total_assets: num(row.total_assets),
      total_liabilities: num(row.total_liabilities),
      total_equity: num(row.total_equity),
    }))
    .filter((row) => row.period_end && row.period)
    .sort((a, b) => a.period_end.localeCompare(b.period_end));

  const empty = {
    period_end: null,
    currency: null,
    eps_ttm: null,
    net_profit_ttm: null,
    bvps: null,
    pe_ratio: null,
    pb_ratio: null,
    roe: null,
  };

  if (normalized.length === 0) {
    return empty;
  }

  const profitTtm = computeTtm(normalized, 'net_profit');
  const latestBalance = [...normalized].reverse().find((row) => row.total_equity !== null);
  const currency = latestBalance?.currency ?? profitTtm.currency ?? 'IDR';
  const shares = num(listedShares);
  const netProfitTtm = profitTtm.currency === currency ? profitTtm.value : null;
  // In the currency of the report. Six decimals, because a dollar per share can be tiny.
  const epsTtm = netProfitTtm !== null && shares > 0 ? round(netProfitTtm / shares, 6) : null;

  const equity = latestBalance?.total_equity ?? null;
  const bvps = equity !== null && shares > 0 ? round(equity / shares, 4) : null;

  // ROE compares two flow/stock figures in the same reporting currency regardless of IDR share price.
  const roe = netProfitTtm !== null && equity > 0
    ? round(netProfitTtm / equity, 6)
    : null;

  // P/E and P/B compare an IDR share price against per-share fundamentals, so only compute for IDR reports.
  const price = num(close);
  const canPriceRatio = currency === 'IDR' && price !== null && price > 0;
  const peRatio = canPriceRatio && netProfitTtm > 0 && shares > 0 ? round((price * shares) / netProfitTtm, 4) : null;
  const pbRatio = canPriceRatio && bvps > 0 ? round(price / bvps, 4) : null;

  return {
    period_end: profitTtm.period_end ?? latestBalance?.period_end ?? null,
    currency,
    eps_ttm: epsTtm,
    net_profit_ttm: netProfitTtm,
    bvps,
    pe_ratio: peRatio,
    pb_ratio: pbRatio,
    roe,
  };
}
