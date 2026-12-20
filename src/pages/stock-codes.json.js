import { canonicalCode, oldCodes } from '../lib/data.js';

export const GET = () => {
  const map = {};

  const registry = oldCodes();

  for (const row of registry) {
    if (row.current_code && row.current_code !== row.code) {
      map[row.code] = canonicalCode(row.code, registry);
    }
  }

  return new Response(JSON.stringify(map), { headers: { 'Content-Type': 'application/json' } });
};
