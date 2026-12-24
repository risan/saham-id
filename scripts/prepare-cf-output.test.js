import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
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

  const result = await prepareBuildOutput(root, {});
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

test('packs the files that the Worker imports, each once', async (t) => {
  const root = await makeProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const files = {
    'worker.js': "import{a}from'./lib/a.js';\nexport { b } from './lib/b.js';\nexport default { a };\n",
    'lib/a.js': 'import {\n  b,\n} from "./b.js";\nexport const a = b;\n',
    'lib/b.js': "export const b = 'from';\n",
  };
  await fs.mkdir(path.join(root, 'src', 'lib'));

  for (const [name, source] of Object.entries(files)) {
    await fs.writeFile(path.join(root, 'src', name), source);
  }

  await prepareBuildOutput(root, {});
  const worker = path.join(root, '.cloudflare', 'output', 'v1', 'workers', 'default');
  const { manifest } = JSON.parse(await fs.readFile(path.join(worker, 'worker.config.json'), 'utf8'));

  assert.deepEqual(Object.keys(manifest.modules).sort(), ['index.js', 'lib/a.js', 'lib/b.js']);
  assert.equal(await fs.readFile(path.join(worker, 'bundle', 'lib', 'a.js'), 'utf8'), files['lib/a.js']);

  for (const specifier of ['some-package', 'node:fs', '../dist/index.js']) {
    for (const source of [`import x from '${specifier}';\n`, `export * from"${specifier}";\n`, `import '${specifier}';\n`]) {
      await fs.writeFile(path.join(root, 'src', 'worker.js'), source);
      await assert.rejects(prepareBuildOutput(root, {}), /may only import/);
    }
  }
});

test('packs the real Worker with everything that it needs to start', async (t) => {
  const root = await makeProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.cp(new URL('../src/worker.js', import.meta.url), path.join(root, 'src', 'worker.js'));

  for (const folder of ['lib', 'vendor']) {
    await fs.cp(new URL(`../src/${folder}`, import.meta.url), path.join(root, 'src', folder), { recursive: true });
  }

  await prepareBuildOutput(root, {});
  const bundle = path.join(root, '.cloudflare', 'output', 'v1', 'workers', 'default', 'bundle');
  await fs.writeFile(path.join(bundle, 'package.json'), '{"type":"module"}');
  const { default: worker } = await import(pathToFileURL(path.join(bundle, 'index.js')).href);
  const response = await worker.fetch(new Request('https://saham.risanb.com/api/x.json', { method: 'OPTIONS' }), {});

  assert.equal(response.status, 204);
});

test('only the build of main in Workers Builds gives the Worker a release', async (t) => {
  const root = await makeProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const live = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main', WORKERS_CI_COMMIT_SHA: '0123456789abcdef' };
  const releaseWith = async (env) => {
    await prepareBuildOutput(root, env);
    const file = path.join(root, '.cloudflare', 'output', 'v1', 'workers', 'default', 'worker.config.json');

    return JSON.parse(await fs.readFile(file, 'utf8')).env.OOOPS_RELEASE;
  };

  assert.deepEqual(await releaseWith(live), { type: 'text', value: '0123456' });
  assert.equal(await releaseWith({ ...live, WORKERS_CI_BRANCH: 'a-change' }), undefined);
  assert.equal(await releaseWith({ ...live, WORKERS_CI: undefined }), undefined);
  assert.equal(await releaseWith({}), undefined);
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

  await assert.rejects(prepareBuildOutput(root, {}), /exactly one custom-domain route/);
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

  await assert.rejects(prepareBuildOutput(root, {}), /Unsupported Wrangler configuration fields/);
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

  await assert.rejects(prepareBuildOutput(root, {}), /exact production domain/);
  await assert.rejects(fs.access(path.join(root, '.cloudflare', 'output', 'v1')));
});
