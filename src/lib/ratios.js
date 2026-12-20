const num = (value) => {
  if (value === '' || value === null || value === undefined) {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const round = (value, digits) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

// Allow weighted-average share counts to differ from current shares without hiding clear unit errors.
const EPS_PER_SHARE_TOLERANCE = 10;

const yearOf = (periodEnd) => (periodEnd ? Number(periodEnd.slice(0, 4)) : null);

function findPeriod(reports, year, period) {
  return reports.find((row) => yearOf(row.period_end) === year && row.period === period) ?? null;
}

// IDX quarterly figures are year-to-date cumulative (Q1=3m, Q2=6m, Q3=9m, FY=12m).
// TTM(Qn, Y) = Qn(Y) + FY(Y-1) - Qn(Y-1).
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
  const prevFy = findPeriod(withField, latestYear - 1, 'FY');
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

function epsMatchesProfitPerShare(eps, profitPerShare) {
  if (profitPerShare === null) {
    return true;
  }

  if (eps === 0 || profitPerShare === 0) {
    return eps === profitPerShare;
  }

  if (Math.sign(eps) !== Math.sign(profitPerShare)) {
    return false;
  }

  const multiple = Math.abs(eps / profitPerShare);

  return Number.isFinite(multiple)
    && multiple >= 1 / EPS_PER_SHARE_TOLERANCE
    && multiple <= EPS_PER_SHARE_TOLERANCE;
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
      eps: num(row.eps),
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
  const epsTtmRaw = computeTtm(normalized, 'eps');
  const latestBalance = [...normalized].reverse().find((row) => row.total_equity !== null);
  const currency = latestBalance?.currency ?? profitTtm.currency ?? epsTtmRaw.currency ?? 'IDR';
  const shares = num(listedShares);
  const netProfitTtm = profitTtm.currency === currency ? profitTtm.value : null;
  const profitPerShare = netProfitTtm !== null && shares !== null && shares > 0
    ? netProfitTtm / shares
    : null;
  const hasReportedEps = epsTtmRaw.value !== null;
  const reportedEpsMatchesProfit = profitTtm.value === null
    || (epsTtmRaw.period_end === profitTtm.period_end && epsTtmRaw.currency === profitTtm.currency);
  const reportedEpsIsConsistent = epsMatchesProfitPerShare(epsTtmRaw.value, profitPerShare);

  let epsTtm = null;

  if (hasReportedEps && epsTtmRaw.currency === currency && reportedEpsMatchesProfit && reportedEpsIsConsistent) {
    epsTtm = epsTtmRaw.value;
  } else if (!hasReportedEps && netProfitTtm !== null && shares !== null && shares > 0) {
    epsTtm = round(netProfitTtm / shares, 4);
  }

  const equity = latestBalance?.total_equity ?? null;
  const bvps = equity !== null && shares !== null && shares > 0 ? round(equity / shares, 4) : null;

  // ROE compares two flow/stock figures in the same reporting currency regardless of IDR share price.
  const roe = netProfitTtm !== null && equity > 0
    ? round(netProfitTtm / equity, 6)
    : null;

  // P/E and P/B compare an IDR share price against per-share fundamentals, so only compute for IDR reports.
  const price = num(close);
  const canPriceRatio = currency === 'IDR' && price !== null && price > 0;
  const peRatio = canPriceRatio && netProfitTtm > 0 && epsTtm > 0 ? round(price / epsTtm, 4) : null;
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
