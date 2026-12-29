import { workerErrors } from './lib/worker-errors.js';

// Does three jobs; everything else is a static asset (see `runWorkerFirst` in cloudflare.config.ts).
// 1. Sends a first-time visitor of "/" to the English page when Cloudflare says they are outside Indonesia.
// 2. Sends an old or lower-case stock code (page, API JSON, or CSV path) to the current code with a 301. The map of
//    old codes comes from /stock-codes.json, so the lookup needs no redirect line per code.
// 3. Builds /csv/prices/<CODE>.csv on the fly from /api/stocks/<CODE>.json to stay under Cloudflare's file limit.

const STOCK_PATH = /^\/(en\/)?saham\/([A-Za-z0-9_-]+)\/?$/;
const API_PATH = /^\/api\/stocks\/([A-Za-z0-9_-]+)\.json$/;
const CSV_PATH = /^\/csv\/(prices|dividends|splits|financials|shareholders|investor-types)\/([A-Za-z0-9_-]+)\.csv$/;
const CRAWLER_USER_AGENT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|lighthouse/i;
const CORS_METHODS = 'GET, HEAD, OPTIONS';
const CSV_DATASETS = {
  prices: {
    field: 'history',
    columns: ['date', 'open', 'high', 'low', 'close', 'adj_close', 'volume', 'value', 'source'],
  },
  dividends: {
    field: 'dividends',
    columns: ['ex_date', 'amount', 'currency', 'source'],
  },
  splits: {
    field: 'splits',
    columns: ['date', 'numerator', 'denominator', 'source'],
  },
  financials: {
    field: 'financials',
    columns: ['period_end', 'period', 'currency', 'revenue', 'net_profit', 'total_assets', 'total_liabilities', 'total_equity', 'eps', 'published', 'source_url'],
  },
  shareholders: {
    field: 'shareholders',
    columns: ['date', 'holder', 'shares', 'percentage', 'source'],
  },
  'investor-types': {
    field: 'investor_types',
    columns: [
      'date', 'local_is', 'local_cp', 'local_pf', 'local_ib', 'local_id', 'local_mf', 'local_sc', 'local_fd', 'local_ot', 'local_total',
      'foreign_is', 'foreign_cp', 'foreign_pf', 'foreign_ib', 'foreign_id', 'foreign_mf', 'foreign_sc', 'foreign_fd', 'foreign_ot', 'foreign_total', 'source',
    ],
  },
};

function chosenLanguage(request) {
  const cookie = /(?:^|;\s*)lang=(id|en)(?:;|$)/.exec(request.headers.get('Cookie') ?? '');

  return cookie ? cookie[1] : null;
}

function prefersEnglish(request) {
  const language = chosenLanguage(request);

  if (language) {
    return language === 'en';
  }

  const country = request.cf?.country;

  return Boolean(country) && country !== 'ID';
}

function isCorsPath(pathname) {
  return pathname.startsWith('/api/') || pathname.startsWith('/csv/') || pathname === '/stock-codes.json';
}

async function serveHome(request, env) {
  const userAgent = request.headers.get('User-Agent') ?? '';

  if (!CRAWLER_USER_AGENT.test(userAgent) && prefersEnglish(request)) {
    return new Response(null, {
      status: 302,
      headers: { Location: `/en/${new URL(request.url).search}`, 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
    });
  }

  const response = await env.ASSETS.fetch(request);
  const home = new Response(response.body, response);

  home.headers.append('Vary', 'Cookie');

  return home;
}

async function currentCode(env, request, code) {
  const response = await env.ASSETS.fetch(new URL('/stock-codes.json', request.url));

  if (!response.ok) {
    return null;
  }

  return (await response.json())[code.toUpperCase()] ?? null;
}

function withCors(response, method = 'GET') {
  const headers = new Headers(response.headers);

  headers.set('Access-Control-Allow-Origin', '*');

  return new Response(method === 'HEAD' ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function preflightResponse(request) {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': CORS_METHODS,
      'Access-Control-Allow-Headers': request.headers.get('Access-Control-Request-Headers') || '*',
      'Access-Control-Max-Age': '600',
      Vary: 'Access-Control-Request-Headers',
    },
  });
}

function methodNotAllowed() {
  return new Response(null, {
    status: 405,
    headers: {
      Allow: CORS_METHODS,
      'Access-Control-Allow-Origin': '*',
    },
  });
}

function redirectTo(location) {
  return new Response(null, {
    status: 301,
    headers: {
      Location: location,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

async function redirectOldCode(request, env, url, code, target) {
  const wanted = (await currentCode(env, request, code)) ?? code.toUpperCase();

  if (wanted !== code) {
    return redirectTo(`${target(wanted)}${url.search}`);
  }

  return withCors(await env.ASSETS.fetch(request), request.method);
}

function csvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }

  const text = String(value);

  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(rows, columns) {
  const lines = [
    columns.join(','),
    ...rows.map((row) => columns.map((column) => csvCell(row?.[column])).join(',')),
  ];

  return `${lines.join('\n')}\n`;
}

function csvResponse(rows, columns, method = 'GET') {
  return new Response(method === 'HEAD' ? null : toCsv(rows, columns), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

async function serveStockCsv(request, env, url, datasetName, code) {
  const upper = code.toUpperCase();
  const wanted = (await currentCode(env, request, upper)) ?? upper;

  // A lower-case code gets its file directly, because a script may not follow a redirect.
  if (wanted !== upper) {
    return redirectTo(`/csv/${datasetName}/${wanted}.csv${url.search}`);
  }

  const asset = await env.ASSETS.fetch(new URL(`/api/stocks/${upper}.json`, request.url));

  if (asset.status === 404) {
    return withCors(new Response('Not found', { status: 404 }), request.method);
  }

  if (!asset.ok) {
    return withCors(asset, request.method);
  }

  if (request.method === 'HEAD') {
    return csvResponse([], CSV_DATASETS[datasetName].columns, 'HEAD');
  }

  const stock = await asset.json();
  const dataset = CSV_DATASETS[datasetName];

  return csvResponse(Array.isArray(stock[dataset.field]) ? stock[dataset.field] : [], dataset.columns);
}

const site = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsPath = isCorsPath(url.pathname);

    if (corsPath && request.method === 'OPTIONS') {
      return preflightResponse(request);
    }

    if (corsPath && request.method !== 'GET' && request.method !== 'HEAD') {
      return methodNotAllowed();
    }

    if (url.pathname === '/') {
      return serveHome(request, env);
    }

    const page = STOCK_PATH.exec(url.pathname);

    if (page) {
      return redirectOldCode(request, env, url, page[2], (current) => `/${page[1] ? 'en/' : ''}saham/${current}/`);
    }

    const api = API_PATH.exec(url.pathname);

    if (api) {
      return redirectOldCode(request, env, url, api[1], (current) => `/api/stocks/${current}.json`);
    }

    const csv = CSV_PATH.exec(url.pathname);

    if (csv) {
      return serveStockCsv(request, env, url, csv[1], csv[2]);
    }

    const response = await env.ASSETS.fetch(request);

    return corsPath ? withCors(response, request.method) : response;
  },
};

export default {
  fetch: (request, env, context) => workerErrors(env).watch(site).fetch(request, env, context),
};
