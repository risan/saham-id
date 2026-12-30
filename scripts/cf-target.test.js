import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertExpectedBuildOutput, buildCfCiArgs, cfExecutable, readExpectedBuildOutput } from './cf-target.js';

test('accepts only the exact production Worker and custom domain', () => {
  assert.equal(assertExpectedBuildOutput({
    name: 'saham-id',
    workersDev: false,
    domains: ['saham.datatins.com'],
  }), 'saham.datatins.com');

  assert.throws(() => assertExpectedBuildOutput({
    name: 'other-worker',
    workersDev: false,
    domains: ['saham.datatins.com'],
  }), /expected production target/);
  assert.throws(() => assertExpectedBuildOutput({
    name: 'saham-id',
    workersDev: false,
    domains: ['launch.example.test'],
  }), /exact production domain/);
  assert.throws(() => assertExpectedBuildOutput({
    name: 'saham-id',
    workersDev: true,
    domains: ['saham.datatins.com'],
  }), /expected production target/);
  assert.throws(() => assertExpectedBuildOutput({
    name: 'saham-id',
    workersDev: false,
    domains: ['saham.datatins.com', 'other.example.test'],
  }), /exact production domain/);
});

test('rejects a route and a binding that the site does not use', () => {
  const config = { name: 'saham-id', workersDev: false, domains: ['saham.datatins.com'] };

  assert.throws(() => assertExpectedBuildOutput({
    ...config,
    triggers: [{ type: 'fetch', pattern: 'other.example.test/*' }],
  }), /routes or other triggers/);
  assert.throws(() => assertExpectedBuildOutput({
    ...config,
    env: { ASSETS: { type: 'assets' }, FEATURE_FLAG: { type: 'text', value: 'enabled' } },
  }), /unexpected bindings: FEATURE_FLAG/);
});

test('Workers Builds deploys the prebuilt artifact through the project-local cf CLI', () => {
  assert.deepEqual(buildCfCiArgs(), ['deploy', '--prebuilt', '--provision=false']);
  assert.equal(cfExecutable('/project'), '/project/node_modules/.bin/cf');
});

test('package and Workers Builds scripts build once and use the supported Node contract', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

  assert.equal(packageJson.scripts['cf:package'], 'npm run build && node scripts/prepare-cf-output.js');
  assert.equal(packageJson.scripts['cf:deploy:ci'], 'node scripts/cf-ci-deploy.js');
  assert.equal(packageJson.scripts['cf:deploy:local'], 'node scripts/cf-local-command.js deploy');
  assert.equal(packageJson.scripts.preview, undefined);
  assert.equal(packageJson.devDependencies.wrangler, undefined);
  assert.equal(packageJson.engines.node, '^22.23.0 || ^24.22.0 || ^26.12.0');

  const nodeVersion = (await readFile(new URL('../.node-version', import.meta.url), 'utf8')).trim();
  assert.equal(nodeVersion, '24.22.0');
});

test('deployment-time Build Output validation rejects a mismatched domain', async (t) => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'cf-target-test-'));
  const configPath = path.join(projectRoot, '.cloudflare', 'output', 'v1', 'workers', 'default');
  await mkdir(configPath, { recursive: true });
  await writeFile(path.join(configPath, 'worker.config.json'), JSON.stringify({
    name: 'saham-id',
    workersDev: false,
    domains: ['launch.example.test'],
  }));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));

  await assert.rejects(readExpectedBuildOutput(projectRoot), /exact production domain/);
});
