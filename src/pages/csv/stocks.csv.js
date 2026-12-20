import { allStocks, toCsv } from '../../lib/data.js';

export const GET = () => new Response(toCsv(allStocks()), { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
