import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  EXPECTED_DOMAIN,
  buildCfCiArgs,
  cfExecutable,
  readExpectedBuildOutput,
} from './cf-target.js';
import { findZoneOwnerForHostname, listZones } from './cf-zone.js';

export function assertWorkersBuildEnvironment(env) {
  if (env.WORKERS_CI !== '1') {
    throw new Error('cf deploy is allowed only from Cloudflare Workers Builds.');
  }

  if (env.WORKERS_CI_BRANCH !== 'main') {
    throw new Error('cf deploy is allowed only for the main branch.');
  }
}

export function assertManagedCredentials(env) {
  if (typeof env.CLOUDFLARE_API_TOKEN !== 'string' || env.CLOUDFLARE_API_TOKEN.length === 0) {
    throw new Error('Managed CLOUDFLARE_API_TOKEN is required for Workers Builds deployment.');
  }

  if (typeof env.CLOUDFLARE_ACCOUNT_ID !== 'string' || env.CLOUDFLARE_ACCOUNT_ID.length === 0) {
    throw new Error('Managed CLOUDFLARE_ACCOUNT_ID is required for Workers Builds deployment.');
  }

  if (Object.hasOwn(env, 'CLOUDFLARE_ZONE_ID')) {
    throw new Error('CLOUDFLARE_ZONE_ID must be unset for Workers Builds deployment.');
  }
}

export function assertManagedZoneOwner(accountId, zones) {
  const zoneOwner = findZoneOwnerForHostname(EXPECTED_DOMAIN, zones);
  if (zoneOwner.accountId !== accountId) {
    throw new Error('Managed account does not own the active production zone.');
  }

  return zoneOwner;
}

function runCf(projectRoot, args, env) {
  const result = spawnSync(cfExecutable(projectRoot), args, {
    cwd: projectRoot,
    env,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    timeout: 60 * 1000,
  });

  if (result.error || result.status !== 0) {
    throw new Error(`Project-local cf command failed${result.status === null ? '' : ` with exit code ${result.status}`}.`);
  }

  return result.stdout;
}

function listManagedZones(projectRoot, env) {
  return listZones((page) => runCf(projectRoot, [
    'zones',
    'list',
    '--per-page',
    '100',
    '--page',
    String(page),
  ], env));
}

export async function deployFromWorkersBuilds(projectRoot = process.cwd(), env = process.env) {
  assertWorkersBuildEnvironment(env);
  assertManagedCredentials(env);
  await readExpectedBuildOutput(projectRoot);
  assertManagedZoneOwner(env.CLOUDFLARE_ACCOUNT_ID, listManagedZones(projectRoot, env));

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
