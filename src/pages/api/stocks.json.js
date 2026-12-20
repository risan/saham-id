import { allStocks, latestDataDate, stockSummary } from '../../lib/data.js';

export const GET = () => new Response(JSON.stringify({ updated: latestDataDate(), stocks: allStocks().map(stockSummary) }), { headers: { 'Content-Type': 'application/json' } });
