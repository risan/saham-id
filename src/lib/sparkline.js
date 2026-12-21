export const SPARKLINE_MAX_POINTS = 48;

const PERIOD_MONTHS = {
  '3m': 3,
  '1y': 12,
};

function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function subtractCalendarMonths(isoDate, months) {
  if (!isIsoDate(isoDate) || !Number.isInteger(months) || months < 0) {
    return null;
  }

  const [year, month, day] = isoDate.split('-').map(Number);
  const targetMonth = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate();

  targetMonth.setUTCDate(Math.min(day, lastDay));

  return targetMonth.toISOString().slice(0, 10);
}

export function downsampleSeries(values, maxPoints = SPARKLINE_MAX_POINTS) {
  if (!Array.isArray(values) || !Number.isInteger(maxPoints) || maxPoints < 1) {
    return [];
  }

  const cleanValues = values.filter(Number.isFinite);

  if (cleanValues.length <= maxPoints) {
    return cleanValues;
  }

  if (maxPoints === 1) {
    return [cleanValues.at(-1)];
  }

  return Array.from({ length: maxPoints }, (_, index) => {
    const sourceIndex = Math.round((index * (cleanValues.length - 1)) / (maxPoints - 1));

    return cleanValues[sourceIndex];
  });
}

function closeOf(point) {
  if (Number.isFinite(point.adj_close) && point.adj_close > 0) {
    return point.adj_close;
  }

  return Number.isFinite(point.close) && point.close > 0 ? point.close : null;
}

function pricesBetween(history, startDate, endDate) {
  return history
    .filter((point) => point.date >= startDate && point.date <= endDate && isIsoDate(point.date))
    .map((point) => ({ date: point.date, close: closeOf(point) }))
    .filter((point) => point.close !== null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((point) => point.close);
}

export function buildSparklineSeries(stocks, marketDate) {
  const trends = {};

  if (!isIsoDate(marketDate) || !Array.isArray(stocks)) {
    return trends;
  }

  for (const stock of stocks) {
    if (stock.status !== 'active' || !stock.code || !Array.isArray(stock.history)) {
      continue;
    }

    const windows = {};
    let hasPrices = false;

    for (const [period, months] of Object.entries(PERIOD_MONTHS)) {
      const startDate = subtractCalendarMonths(marketDate, months);
      const values = pricesBetween(stock.history, startDate, marketDate);

      windows[period] = downsampleSeries(values);
      hasPrices ||= windows[period].length > 0;
    }

    if (hasPrices) {
      trends[stock.code] = windows;
    }
  }

  return trends;
}

export function sparklineGeometry(series, width = 96, height = 24, padding = 3) {
  const values = Array.isArray(series) ? series.filter(Number.isFinite) : [];

  if (values.length === 0) {
    return null;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const plotWidth = width - padding * 2;
  const plotHeight = height - padding * 2;
  const points = values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : padding + (index * plotWidth) / (values.length - 1);
    const y = max === min ? height / 2 : padding + ((max - value) * plotHeight) / (max - min);

    return {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
    };
  });
  const first = values[0];
  const last = values.at(-1);
  const tone = last > first ? 'gain' : last < first ? 'loss' : 'flat';

  return {
    tone,
    coordinates: points.map(({ x, y }) => `${x},${y}`).join(' '),
    end: points.at(-1),
  };
}
