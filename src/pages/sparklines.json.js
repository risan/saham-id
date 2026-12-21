import { allStocks, latestDataDate } from '../lib/data.js';
import { buildSparklineSeries } from '../lib/sparkline.js';

export const GET = () => {
  const trends = buildSparklineSeries(allStocks(), latestDataDate());

  return new Response(JSON.stringify(trends), {
    headers: { 'Content-Type': 'application/json' },
  });
};
