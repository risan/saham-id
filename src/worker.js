// Does two jobs; everything else is a static asset (see `run_worker_first` in wrangler.toml).
// 1. Sends a first-time visitor of "/" to the English page when Cloudflare says they are outside Indonesia.
// 2. Sends an old stock code (page or API path) to the current code with a 301. The map comes from
//    /stock-codes.json, so the lookup needs no redirect line per code.

const STOCK_PATH = /^\/(en\/)?saham\/([A-Za-z0-9_-]+)\/?$/;
const API_PATH = /^\/api\/stocks\/([A-Za-z0-9_-]+)\.json$/;
const CRAWLER_USER_AGENT = /bot|crawl|spider|slurp|preview|facebookexternalhit|lighthouse/i;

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

async function redirectOldCode(request, env, url, pathname, code, target) {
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/') {
      return serveHome(request, env);
    }

    const page = STOCK_PATH.exec(url.pathname);

    if (page) {
      return redirectOldCode(request, env, url, url.pathname, page[2], (current) => `/${page[1] ? 'en/' : ''}saham/${current}/`);
    }

    const api = API_PATH.exec(url.pathname);

    if (api) {
      return redirectOldCode(request, env, url, url.pathname, api[1], (current) => `/api/stocks/${current}.json`);
    }

    return env.ASSETS.fetch(request);
  },
};
