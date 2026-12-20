import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { prepareBuildOutput } from './prepare-cf-output.js';

async function makeProject(toml = `
name = "saham-id"
main = "src/worker.js"
compatibility_date = "2026-12-08"

[[routes]]
 pattern = "saham.risanb.com"
custom_domain = true

[assets]
directory = "./dist"
binding = "ASSETS"
not_found_handling = "404-page"
run_worker_first = ["/api/*", "/csv/*", "/stock-codes.json"]
`) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-output-test-'));
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.mkdir(path.join(root, 'dist', 'api'), { recursive: true });
  await fs.mkdir(path.join(root, 'dist', 'csv'), { recursive: true });
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'saham-id', version: '1.0.0' }));
  await fs.writeFile(path.join(root, 'wrangler.toml'), toml);
  await fs.writeFile(path.join(root, 'src', 'worker.js'), 'export default { fetch(request, env) { return env.ASSETS.fetch(request); } };\n');
  await fs.writeFile(path.join(root, 'dist', 'index.html'), '<html lang="id"></html>\n');
  await fs.writeFile(path.join(root, 'dist', 'api', 'data.json'), '{"ok":true}\n');
  await fs.writeFile(path.join(root, 'dist', 'csv', 'stocks.csv'), 'symbol\nTEST\n');

  return root;
}

test('creates a self-contained v1 Build Output from the project config', async (t) => {
  const root = await makeProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const result = await prepareBuildOutput(root);
  const versionRoot = path.join(root, '.cloudflare', 'output', 'v1');
  const rootConfig = JSON.parse(await fs.readFile(path.join(versionRoot, 'config.json'), 'utf8'));
  const workerConfig = JSON.parse(await fs.readFile(path.join(versionRoot, 'workers', 'default', 'worker.config.json'), 'utf8'));

  assert.equal(result.outputDir, versionRoot);
  assert.deepEqual(rootConfig.buildContext, { isPreview: false });
  assert.equal('accountId' in rootConfig, false);
  assert.equal('settings' in rootConfig, false);
  assert.equal(workerConfig.name, 'saham-id');
  assert.equal(workerConfig.compatibilityDate, '2026-12-08');
  assert.deepEqual(workerConfig.domains, ['saham.risanb.com']);
  assert.equal(workerConfig.workersDev, false);
  assert.deepEqual(workerConfig.assets, {
    notFoundHandling: '404-page',
    runWorkerFirst: ['/api/*', '/csv/*', '/stock-codes.json'],
  });
  assert.deepEqual(workerConfig.env, { ASSETS: { type: 'assets' } });
  assert.equal('triggers' in workerConfig, false);
  assert.deepEqual(workerConfig.manifest, {
    type: 'complete',
    mainModule: 'index.js',
    modules: { 'index.js': { type: 'esm' } },
  });
  assert.equal(
    await fs.readFile(path.join(versionRoot, 'workers', 'default', 'bundle', 'index.js'), 'utf8'),
    await fs.readFile(path.join(root, 'src', 'worker.js'), 'utf8'),
  );
  assert.equal(
    await fs.readFile(path.join(versionRoot, 'workers', 'default', 'assets', 'csv', 'stocks.csv'), 'utf8'),
    'symbol\nTEST\n',
  );
});

test('rejects an additional route instead of omitting or widening its scope', async (t) => {
  const root = await makeProject(`
name = "saham-id"
main = "src/worker.js"
compatibility_date = "2026-12-08"

[[routes]]
 pattern = "saham.risanb.com"
custom_domain = true

[[routes]]
pattern = "other.example.test/*"

[assets]
directory = "./dist"
binding = "ASSETS"
run_worker_first = ["/api/*", "/csv/*"]
`);
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  await assert.rejects(prepareBuildOutput(root), /exactly one custom-domain route/);
});

test('rejects configured variables rather than writing values into Build Output', async (t) => {
  const root = await makeProject(`
name = "saham-id"
main = "src/worker.js"
compatibility_date = "2026-12-08"
vars = { FEATURE_FLAG = "enabled" }

[[routes]]
 pattern = "saham.risanb.com"
custom_domain = true

[assets]
directory = "./dist"
binding = "ASSETS"
run_worker_first = ["/api/*", "/csv/*"]
`);
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  await assert.rejects(prepareBuildOutput(root), /Unsupported Wrangler configuration fields/);
});

test('rejects a custom domain outside the exact production target', async (t) => {
  const root = await makeProject(`
name = "saham-id"
main = "src/worker.js"
compatibility_date = "2026-12-08"

[[routes]]
pattern = "launch.example.test"
custom_domain = true

[assets]
directory = "./dist"
binding = "ASSETS"
run_worker_first = ["/api/*", "/csv/*"]
`);
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  await assert.rejects(prepareBuildOutput(root), /exact production domain/);
  await assert.rejects(fs.access(path.join(root, '.cloudflare', 'output', 'v1')));
});
