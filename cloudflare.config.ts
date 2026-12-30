import { bindings, defineConfig } from 'cf/config';

// scripts/prepare-cf-output.js packs the Worker and dist/ with these settings.
export default defineConfig({
  worker: {
    name: 'saham-id',
    compatibilityDate: '2026-10-01',
    entrypoint: 'src/worker.js',
    domains: ['saham.datatins.com'],
    workersDev: false,
    assets: {
      notFoundHandling: '404-page',
      // The Worker handles CORS preflights before static assets on every API and CSV path.
      runWorkerFirst: ['/', '/saham/*', '/en/saham/*', '/api/*', '/csv/*', '/stock-codes.json'],
    },
    env: { ASSETS: bindings.assets() },
  },
});
