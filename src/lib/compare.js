export const CHART_RANGES = ['1m', '6m', 'ytd', '1y', '3y', '5y', 'all'];
export const MAX_COMPARE_ITEMS = 5;

export function rangeStartDate(endDate, range) {
  if (!endDate || range === 'all') {
    return null;
  }

  const [year, month, day] = endDate.split('-').map(Number);

  if (range === 'ytd') {
    return `${year}-01-01`;
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  if (range === '1m') {
    date.setUTCMonth(date.getUTCMonth() - 1);
  } else if (range === '6m') {
    date.setUTCMonth(date.getUTCMonth() - 6);
  } else if (range === '1y') {
    date.setUTCFullYear(date.getUTCFullYear() - 1);
  } else if (range === '3y') {
    date.setUTCFullYear(date.getUTCFullYear() - 3);
  } else if (range === '5y') {
    date.setUTCFullYear(date.getUTCFullYear() - 5);
  }

  return date.toISOString().slice(0, 10);
}

// Rebase multiple { date, value } series onto a common date grid starting at 100.
export function rebaseSeries(items, range = '1y') {
  const validItems = items
    .map((item) => ({
      ...item,
      points: (item.points ?? [])
        .filter((point) => point.date && Number.isFinite(point.value) && point.value > 0)
        .sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .filter((item) => item.points.length > 0);

  if (validItems.length === 0) {
    return { dates: [], series: [] };
  }

  const latestDate = validItems
    .map((item) => item.points.at(-1).date)
    .sort()
    .at(-1);

  const rangeStart = rangeStartDate(latestDate, range);
  const firstOverlap = validItems
    .map((item) => item.points[0].date)
    .sort()
    .at(-1);

  const startDate = rangeStart && rangeStart > firstOverlap ? rangeStart : firstOverlap;
  const dateSet = new Set();

  for (const item of validItems) {
    for (const point of item.points) {
      if (point.date >= startDate) {
        dateSet.add(point.date);
      }
    }
  }

  const dates = [...dateSet].sort();

  if (dates.length === 0) {
    return { dates: [], series: [] };
  }

  const series = validItems.map((item) => {
    const byDate = new Map(item.points.map((point) => [point.date, point.value]));
    // Pick the last value on or before the start date if the exact start date is missing.
    let current = [...item.points].reverse().find((point) => point.date <= dates[0])?.value ?? null;
    const rawValues = [];

    for (const date of dates) {
      if (byDate.has(date)) {
        current = byDate.get(date);
      }

      rawValues.push(current);
    }

    const base = rawValues.find((value) => value !== null && value > 0) ?? null;
    const values = rawValues.map((value) => (value !== null && base ? Number(((value / base) * 100).toFixed(4)) : null));
    const lastValue = [...rawValues].reverse().find((value) => value !== null) ?? null;
    const totalReturn = base && lastValue ? Number((lastValue / base - 1).toFixed(6)) : null;
    const firstValidIndex = rawValues.findIndex((value) => value !== null && value > 0);
    const lastValidIndex = rawValues.length - 1 - [...rawValues].reverse().findIndex((value) => value !== null);

    return {
      id: item.id,
      kind: item.kind,
      label: item.label,
      values,
      base_value: base,
      last_value: lastValue,
      return_pct: totalReturn,
      start_date: firstValidIndex >= 0 ? dates[firstValidIndex] : null,
      end_date: lastValidIndex >= 0 ? dates[lastValidIndex] : null,
    };
  });

  return { dates, series };
}
