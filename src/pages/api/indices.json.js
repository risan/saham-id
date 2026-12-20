import { allIndices, indexSummary } from '../../lib/data.js';

export const GET = () => {
  const indices = allIndices().map(indexSummary);
  const updated = indices.reduce((latest, item) => (item.last_date && item.last_date > latest ? item.last_date : latest), '') || null;

  return new Response(JSON.stringify({ updated, indices }), { headers: { 'Content-Type': 'application/json' } });
};
