import { oldCodes } from '../lib/data.js';

export const GET = () => {
  const map = {};

  for (const row of oldCodes()) {
    if (row.current_code && row.current_code !== row.code) {
      map[row.code] = row.current_code;
    }
  }

  return new Response(JSON.stringify(map), { headers: { 'Content-Type': 'application/json' } });
};
