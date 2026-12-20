import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCfCiArgs, cfExecutable, readExpectedBuildOutput } from './cf-target.js';

export function assertWorkersBuildEnvironment(env) {
  if (env.WORKERS_CI !== '1') {
    throw new Error('cf deploy is allowed only from Cloudflare Workers Builds.');
  }

  if (env.WORKERS_CI_BRANCH !== 'main') {
    throw new Error('cf deploy is allowed only for the main branch.');
  }
}

export async function deployFromWorkersBuilds(projectRoot = process.cwd(), env = process.env) {
  assertWorkersBuildEnvironment(env);
  await readExpectedBuildOutput(projectRoot);

  const result = spawnSync(cfExecutable(projectRoot), buildCfCiArgs(), {
    cwd: projectRoot,
    env,
    encoding: 'utf8',
    timeout: 14 * 60 * 1000,
    stdio: 'ignore',
  });

  if (result.error || result.status !== 0) {
    throw new Error(`Project-local cf deploy failed${result.status === null ? '' : ` with exit code ${result.status}`}.`);
  }

  console.log('Cloudflare Workers Builds deployment completed.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await deployFromWorkersBuilds();
  } catch (error) {
    console.error(`Cloudflare Workers Builds deployment stopped: ${error.message}`);
    process.exitCode = 1;
  }
}
