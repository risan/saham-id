import { captureException, init } from '../vendor/pagepatrol/index.js';

export const ORIGIN = 'https://saham.datatins.com';
export const ENDPOINT = 'https://patrol.risanb.com/api/ingest';
// Public: it can only send errors.
export const KEY = '82b2b1933a3b8fd156432bf8ebf9c000';

// Errors go to PagePatrol, the site owner's own error tracker, and only from the live site.
export function startErrorReports({
  origin = globalThis.location?.origin,
  release = globalThis.document?.documentElement.dataset.release,
} = {}) {
  if (origin !== ORIGIN) {
    return null;
  }

  // Astro only prints the error of a component that cannot start.
  globalThis.addEventListener?.('astro:hydration-error', ({ detail }) => captureException(detail.error));

  return init({
    endpoint: ENDPOINT,
    key: KEY,
    release,
    environment: 'production',
    redact: true,
  });
}

// On import, so that it runs before any island starts.
startErrorReports();
