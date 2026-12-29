import { subtractCalendarMonths } from './sparkline.js';

const round = (value, digits = 4) => Number(value.toFixed(digits));

const scalePrice = (value, factor) => (value === null || value === undefined ? null : round(value * factor, 4));

const scaleVolume = (value, factor) => (value === null || value === undefined ? null : Math.round(value / factor));

const normalizeSplits = (splits) => (splits ?? [])
  .map((split) => ({
    date: split.date,
    numerator: Number(split.numerator),
    denominator: Number(split.denominator),
    source: split.source || 'yahoo',
  }))
  .filter((split) => split.date && Number.isFinite(split.numerator) && split.numerator > 0
    && Number.isFinite(split.denominator) && split.denominator > 0)
  .sort((a, b) => a.date.localeCompare(b.date));

// IDX and Yahoo can date one payment some days apart.
const SAME_DIVIDEND_DAYS = 7;
const SAME_DIVIDEND_AMOUNT = 0.05;

// Yahoo states a dividend per share of today, IDX per share of the day it was paid.
const amountAsPaid = (div, splits) => (
  div.source === 'yahoo' ? div.amount * splitFactorAfter(splits, div.ex_date) : div.amount
);

const isSameDividend = (a, b, splits) => a.currency === b.currency
  && Math.abs(Date.parse(a.ex_date) - Date.parse(b.ex_date)) <= SAME_DIVIDEND_DAYS * 86_400_000
  && Math.abs(amountAsPaid(a, splits) / amountAsPaid(b, splits) - 1) <= SAME_DIVIDEND_AMOUNT;

// Deduplicate dividends, preferring official IDX entries over Yahoo when both list a payment.
export function dedupeDividends(dividends, splits = []) {
  const byDate = new Map();

  for (const div of dividends ?? []) {
    const amount = Number(div.amount);

    if (!div.ex_date || !Number.isFinite(amount) || amount <= 0) {
      continue;
    }

    const currency = (div.currency || 'IDR').toUpperCase();
    const source = (div.source || 'yahoo').toLowerCase();
    const existing = byDate.get(div.ex_date);

    if (!existing || (existing.source !== 'idx' && source === 'idx')) {
      byDate.set(div.ex_date, { ex_date: div.ex_date, amount, currency, source });
    }
  }

  const official = [...byDate.values()].filter((div) => div.source === 'idx');

  return [...byDate.values()]
    .filter((div) => div.source === 'idx' || !official.some((other) => isSameDividend(div, other, splits)))
    .sort((a, b) => a.ex_date.localeCompare(b.ex_date));
}

function splitFactorAfter(splits, isoDate) {
  let factor = 1;

  for (const split of splits) {
    if (split.date > isoDate) {
      factor *= split.numerator / split.denominator;
    }
  }

  return factor;
}

// How far the date and the ratio of a stored split can be from what the exchange did.
const SAME_SPLIT_DAYS = 7;
const SAME_SPLIT_RATIO = 0.05;

// The exchange sets a new reference price (`previous`) on the first day without a right, split, or bonus share. The
// factor for older prices is that price over the last close, or the exact ratio of the split that explains it.
function exchangeAdjustment(previousRow, row, splits) {
  const ratio = row.previous > 0 && previousRow.close > 0 ? row.previous / previousRow.close : 1;

  if (ratio === 1) {
    return { factor: 1, split: null };
  }

  const split = splits.find((candidate) => (
    Math.abs(Date.parse(candidate.date) - Date.parse(row.date)) <= SAME_SPLIT_DAYS * 86_400_000
    && Math.abs((ratio * candidate.numerator) / candidate.denominator - 1) <= SAME_SPLIT_RATIO
  ));

  if (split) {
    return { factor: split.denominator / split.numerator, split };
  }

  // A right or a bonus share can only lower the price. MFIN has one higher reference price, without any such event.
  return { factor: Math.min(ratio, 1), split: null };
}

// Compute backward-adjusted close for an IDX-ordered segment (oldest first).
// Splits, rights issues, and IDR cash dividends between consecutive trading days modify the factor.
function applyBackwardAdjustments(rows, splits, dividends) {
  if (rows.length === 0) {
    return;
  }

  const idrDividends = dividends.filter((div) => div.currency === 'IDR');
  const adjustments = rows.map((row, index) => (index === 0 ? null : exchangeAdjustment(rows[index - 1], row, splits)));
  const appliedSplits = new Set(adjustments.map((adjustment) => adjustment?.split));
  let factor = 1;
  let lastValidClose = null;

  for (let i = rows.length - 1; i >= 0; i--) {
    const current = rows[i];

    if (current.close !== null && current.close > 0) {
      current.adj_close = round(current.close * factor, 4);
      lastValidClose = current.close;
    } else {
      current.adj_close = null;
    }

    if (i === 0) {
      break;
    }

    const prev = rows[i - 1];
    const prevDate = prev.date;
    const currDate = current.date;

    factor *= adjustments[i].factor;

    for (const split of splits) {
      if (split.date > prevDate && split.date <= currDate && !appliedSplits.has(split) && adjustments[i].factor === 1) {
        factor *= split.denominator / split.numerator;
      }
    }

    const baseClose = prev.close !== null && prev.close > 0 ? prev.close : lastValidClose;

    if (baseClose && baseClose > 0) {
      for (const div of idrDividends) {
        if (div.ex_date > prevDate && div.ex_date <= currDate) {
          const rawDiv = amountAsPaid(div, splits);

          if (rawDiv > 0 && rawDiv < baseClose) {
            factor *= (baseClose - rawDiv) / baseClose;
          }
        }
      }
    }
  }
}

export function mergeAndAdjustHistory({ idxRows = [], yahooRows = [], splits = [], dividends = [] }) {
  const cleanSplits = normalizeSplits(splits);
  const cleanDivs = dedupeDividends(dividends, cleanSplits);

  const sortedIdx = [...idxRows]
    .filter((row) => row.date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => ({
      date: row.date,
      open: row.open ?? null,
      high: row.high ?? null,
      low: row.low ?? null,
      close: row.close ?? null,
      adj_close: null,
      previous: row.previous ?? null,
      change: row.change ?? null,
      volume: row.volume ?? null,
      value: row.value ?? null,
      listed_shares: row.listed_shares ?? null,
      source: 'idx',
    }));

  const sortedYahoo = [...yahooRows]
    .filter((row) => row.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sortedIdx.length === 0) {
    return sortedYahoo.map((row) => ({
      date: row.date,
      open: row.open ?? null,
      high: row.high ?? null,
      low: row.low ?? null,
      close: row.close ?? null,
      adj_close: row.adj_close ?? row.close ?? null,
      change: null,
      volume: row.volume ?? null,
      value: null,
      listed_shares: null,
      source: 'yahoo',
    }));
  }

  applyBackwardAdjustments(sortedIdx, cleanSplits, cleanDivs);

  const firstIdxDate = sortedIdx[0].date;
  const postJoinSplitFactor = splitFactorAfter(cleanSplits, firstIdxDate);
  const preJoinYahoo = sortedYahoo.filter((row) => row.date < firstIdxDate);

  if (preJoinYahoo.length === 0) {
    return sortedIdx;
  }

  const yahooByDate = new Map(sortedYahoo.map((row) => [row.date, row]));
  const yahooAtJoin = yahooByDate.get(firstIdxDate);
  const idxAtJoin = sortedIdx[0];

  let anchorScale = postJoinSplitFactor;

  if (yahooAtJoin?.adj_close > 0 && idxAtJoin.adj_close > 0) {
    anchorScale = idxAtJoin.adj_close / yahooAtJoin.adj_close;
  } else {
    const lastPre = preJoinYahoo.at(-1);

    if (lastPre?.adj_close > 0 && idxAtJoin.adj_close > 0 && idxAtJoin.close > 0) {
      const preRawClose = lastPre.close !== null ? lastPre.close * postJoinSplitFactor : null;

      if (preRawClose && preRawClose > 0) {
        const idxAdjustmentFactor = idxAtJoin.adj_close / idxAtJoin.close;

        anchorScale = (preRawClose * idxAdjustmentFactor) / lastPre.adj_close;
      }
    }
  }

  const joinedYahoo = preJoinYahoo.map((row) => {
    const rawSplitFactor = splitFactorAfter(cleanSplits, row.date);

    return {
      date: row.date,
      open: scalePrice(row.open, rawSplitFactor),
      high: scalePrice(row.high, rawSplitFactor),
      low: scalePrice(row.low, rawSplitFactor),
      close: scalePrice(row.close, rawSplitFactor),
      adj_close: row.adj_close !== null && row.adj_close !== undefined
        ? round(row.adj_close * anchorScale, 4)
        : scalePrice(row.close, rawSplitFactor),
      change: null,
      volume: scaleVolume(row.volume, rawSplitFactor),
      value: null,
      listed_shares: null,
      source: 'yahoo',
    };
  });

  return [...joinedYahoo, ...sortedIdx];
}

export function oneYearReturn(history) {
  const priceOf = (point) => point.adj_close ?? point.close;
  const last = [...history].reverse().find((point) => priceOf(point) > 0);

  if (!last) {
    return null;
  }

  const targetDate = subtractCalendarMonths(last.date, 12);
  const firstDate = history[0]?.date;

  if (!firstDate || firstDate > targetDate) {
    return null;
  }

  const base = [...history].reverse().find((point) => point.date <= targetDate && priceOf(point) > 0);

  if (!base) {
    return null;
  }

  return priceOf(last) / priceOf(base) - 1;
}
