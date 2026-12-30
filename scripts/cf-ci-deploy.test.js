import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertWorkersBuildEnvironment, deployFromWorkersBuilds } from './cf-ci-deploy.js';

async function makeProject(t, zones) {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'cf-ci-account-test-'));
  const outputDir = path.join(projectRoot, '.cloudflare', 'output', 'v1', 'workers', 'default');
  const cliDir = path.join(projectRoot, 'node_modules', '.bin');
  const callsPath = path.join(projectRoot, 'calls.txt');
  await mkdir(outputDir, { recursive: true });
  await mkdir(cliDir, { recursive: true });
  await writeFile(path.join(outputDir, 'worker.config.json'), JSON.stringify({
    name: 'saham-id',
    workersDev: false,
    domains: ['saham.datatins.com'],
  }));
  await writeFile(path.join(cliDir, 'cf'), `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args.includes('--profile')) {
  process.exit(90);
}
if (process.env.CLOUDFLARE_ACCOUNT_ID !== process.env.CF_TEST_EXPECTED_ACCOUNT) {
  process.exit(91);
}
fs.appendFileSync(process.env.CF_TEST_CALLS, args[0] + '\\n');
if (args[0] === 'zones') {
  process.stdout.write(process.env.CF_TEST_ZONE_OUTPUT);
}
`);
  await chmod(path.join(cliDir, 'cf'), 0o700);
  t.after(() => rm(projectRoot, { recursive: true, force: true }));

  return {
    projectRoot,
    callsPath,
    env: {
      PATH: process.env.PATH,
      WORKERS_CI: '1',
      WORKERS_CI_BRANCH: 'main',
      CLOUDFLARE_API_TOKEN: 'fixture-token',
      CLOUDFLARE_ACCOUNT_ID: 'account-a',
      CF_TEST_EXPECTED_ACCOUNT: 'account-a',
      CF_TEST_CALLS: callsPath,
      CF_TEST_ZONE_OUTPUT: JSON.stringify(zones),
    },
  };
}

test('permits Workers Builds only for the main branch', () => {
  assert.doesNotThrow(() => assertWorkersBuildEnvironment({
    WORKERS_CI: '1',
    WORKERS_CI_BRANCH: 'main',
  }));
  assert.throws(() => assertWorkersBuildEnvironment({
    WORKERS_CI: '0',
    WORKERS_CI_BRANCH: 'main',
  }), /only from Cloudflare Workers Builds/);
  assert.throws(() => assertWorkersBuildEnvironment({
    WORKERS_CI: '1',
    WORKERS_CI_BRANCH: 'launch-fixes',
  }), /only for the main branch/);
});

test('rejects local and non-main deployments before invoking cf', async (t) => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'cf-ci-guard-test-'));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));

  await assert.rejects(
    deployFromWorkersBuilds(projectRoot, { WORKERS_CI: '0', WORKERS_CI_BRANCH: 'main' }),
    /only from Cloudflare Workers Builds/,
  );
  await assert.rejects(
    deployFromWorkersBuilds(projectRoot, { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'launch-fixes' }),
    /only for the main branch/,
  );
});

test('requires managed token and account selection before any cf call', async (t) => {
  const fixture = await makeProject(t, []);
  const missingToken = { ...fixture.env };
  delete missingToken.CLOUDFLARE_API_TOKEN;
  const missingAccount = { ...fixture.env };
  delete missingAccount.CLOUDFLARE_ACCOUNT_ID;

  await assert.rejects(
    deployFromWorkersBuilds(fixture.projectRoot, missingToken),
    /Managed CLOUDFLARE_API_TOKEN is required/,
  );
  await assert.rejects(
    deployFromWorkersBuilds(fixture.projectRoot, missingAccount),
    /Managed CLOUDFLARE_ACCOUNT_ID is required/,
  );
  await assert.rejects(
    deployFromWorkersBuilds(fixture.projectRoot, { ...fixture.env, CLOUDFLARE_ZONE_ID: 'zone-fixture' }),
    /CLOUDFLARE_ZONE_ID must be unset/,
  );
  await assert.rejects(readFile(fixture.callsPath));
});

test('rejects a CI account that does not own the active production zone before deploy', async (t) => {
  const fixture = await makeProject(t, [
    { name: 'datatins.com', status: 'active', account: { id: 'account-b' } },
  ]);

  await assert.rejects(
    deployFromWorkersBuilds(fixture.projectRoot, fixture.env),
    /Managed account does not own the active production zone/,
  );
  assert.equal(await readFile(fixture.callsPath, 'utf8'), 'zones\n');
});

test('checks zone ownership before invoking the project-local cf deploy command', async (t) => {
  const fixture = await makeProject(t, [
    { name: 'datatins.com', status: 'active', account: { id: 'account-a' } },
  ]);

  await deployFromWorkersBuilds(fixture.projectRoot, fixture.env);

  assert.equal(await readFile(fixture.callsPath, 'utf8'), 'zones\ndeploy\n');
});
