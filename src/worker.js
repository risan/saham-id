// Does three jobs; everything else is a static asset (see `run_worker_first` in wrangler.toml).
// 1. Sends a first-time visitor of "/" to the English page when Cloudflare says they are outside Indonesia.
// 2. Sends an old stock code (page, API JSON, or CSV path) to the current code with a 301. The map comes from
//    /stock-codes.json, so the lookup needs no redirect line per code.
// 3. Builds /csv/prices/<CODE>.csv on the fly from /api/stocks/<CODE>.json to stay under Cloudflare's file limit.

const STOCK_PATH = /^\/(en\/)?saham\/([A-Za-z0-9_-]+)\/?$/;
const API_PATH = /^\/api\/stocks\/([A-Za-z0-9_-]+)\.json$/;
const CSV_PRICES_PATH = /^\/csv\/prices\/([A-Za-z0-9_-]+)\.csv$/;
const CRAWLER_USER_AGENT = /bot|crawl|spider|slurp|preview|facebookexternalhit|lighthouse/i;
const CSV_HEADER = 'date,open,high,low,close,adj_close,volume,value,source';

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

async function redirectOldCode(request, env, url, code, target) {
  const existing = await env.ASSETS.fetch(request);

  if (existing.status !== 404) {
    return existing;
  }

  const current = await currentCode(env, request, code);

  if (!current) {
    return existing;
  }

  return new Response(null, { status: 301, headers: { Location: `${target(current)}${url.search}` } });
}

const cell = (value) => (value === null || value === undefined ? '' : String(value));

async function servePricesCsv(request, env, url, code) {
  const upper = code.toUpperCase();
  const asset = await env.ASSETS.fetch(new URL(`/api/stocks/${upper}.json`, request.url));

  if (asset.status === 404) {
    const current = await currentCode(env, request, upper);

    if (current) {
      return new Response(null, { status: 301, headers: { Location: `/csv/prices/${current}.csv${url.search}` } });
    }

    return new Response('Not found', { status: 404 });
  }

  if (!asset.ok) {
    return asset;
  }

  const stock = await asset.json();
  const lines = [
    CSV_HEADER,
    ...(stock.history ?? []).map((point) => [
      point.date,
      point.open,
      point.high,
      point.low,
      point.close,
      point.adj_close,
      point.volume,
      point.value,
      point.source,
    ].map(cell).join(',')),
  ];

  return new Response(`${lines.join('\n')}\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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

    const csv = CSV_PRICES_PATH.exec(url.pathname);

    if (csv) {
      return servePricesCsv(request, env, url, csv[1]);
    }

    return env.ASSETS.fetch(request);
  },
};
