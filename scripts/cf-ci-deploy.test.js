import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertWorkersBuildEnvironment, deployFromWorkersBuilds } from './cf-ci-deploy.js';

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
