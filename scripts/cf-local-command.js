import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { cfExecutable, readExpectedBuildOutput } from './cf-target.js';

const CF_PROFILE = 'risan';
const CF_VERSION = '1.0.0';
const CF_CLI = cfExecutable();

function normalizeHostname(hostname) {
  return hostname.toLowerCase().replace(/\.$/, '');
}

export function findZoneOwnerForHostname(hostname, zones) {
  const normalizedHostname = normalizeHostname(hostname);
  const matches = zones.filter((zone) => {
    if (typeof zone.name !== 'string') {
      return false;
    }

    const zoneName = normalizeHostname(zone.name);
    return normalizedHostname === zoneName || normalizedHostname.endsWith(`.${zoneName}`);
  });

  if (matches.length === 0) {
    throw new Error('No Cloudflare zone matches the configured Worker domain.');
  }

  const longestNameLength = Math.max(...matches.map((zone) => normalizeHostname(zone.name).length));
  const mostSpecific = matches.filter((zone) => normalizeHostname(zone.name).length === longestNameLength);
  if (mostSpecific.length !== 1) {
    throw new Error('The configured Worker domain has an ambiguous zone owner.');
  }

  const [zone] = mostSpecific;
  if (zone.status !== 'active') {
    throw new Error('The Cloudflare zone matching the Worker domain is not active.');
  }

  if (typeof zone.account?.id !== 'string' || zone.account.id.length === 0) {
    throw new Error('The active Cloudflare zone has no owning account.');
  }

  return { zoneName: zone.name, accountId: zone.account.id };
}

export function assertLocalCredentialScope(zoneOwner, env) {
  if (Object.hasOwn(env, 'CLOUDFLARE_API_TOKEN')) {
    throw new Error('CLOUDFLARE_API_TOKEN must be unset for local profile-scoped commands.');
  }

  if (Object.hasOwn(env, 'CLOUDFLARE_ZONE_ID')) {
    throw new Error('CLOUDFLARE_ZONE_ID must be unset for local profile-scoped commands.');
  }

  if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_ACCOUNT_ID !== zoneOwner.accountId) {
    throw new Error('CLOUDFLARE_ACCOUNT_ID does not own the active Worker zone.');
  }
}

export function buildCfArgs(mode) {
  if (!['dry-run', 'deploy'].includes(mode)) {
    throw new Error('Local cf mode must be dry-run or deploy.');
  }

  const args = ['--profile', CF_PROFILE, 'deploy', '--prebuilt', '--provision=false'];
  if (mode === 'dry-run') {
    args.push('--dry-run');
  }

  return args;
}

function runCf(args, env) {
  const result = spawnSync(CF_CLI, args, {
    cwd: process.cwd(),
    env,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    timeout: 14 * 60 * 1000,
  });

  if (result.error || result.status !== 0) {
    throw new Error(`cf command failed${result.status === null ? '' : ` with exit code ${result.status}`}.`);
  }

  return result.stdout;
}

export function parseJsonOutput(output) {
  try {
    const jsonStart = output.indexOf('[');
    return JSON.parse(jsonStart === -1 ? output : output.slice(jsonStart));
  } catch {
    throw new Error('cf zones list returned a non-JSON response.');
  }
}

function listZones(env) {
  const zones = [];

  for (let page = 1; page <= 100; page += 1) {
    const output = runCf(['--profile', CF_PROFILE, 'zones', 'list', '--per-page', '100', '--page', String(page)], env);
    const result = parseJsonOutput(output);
    if (!Array.isArray(result)) {
      throw new Error('cf zones list returned an unexpected response shape.');
    }

    zones.push(...result);
    if (result.length < 100) {
      return zones;
    }
  }

  throw new Error('cf zones list exceeded the safety pagination limit.');
}

async function loadWorkerDomain() {
  const config = await readExpectedBuildOutput();
  return config.domains[0];
}

async function runLocalCf(mode) {
  const sourceEnv = process.env;
  const queryEnv = { ...sourceEnv };
  delete queryEnv.CLOUDFLARE_ACCOUNT_ID;

  if (Object.hasOwn(sourceEnv, 'CLOUDFLARE_API_TOKEN')) {
    throw new Error('CLOUDFLARE_API_TOKEN must be unset for local profile-scoped commands.');
  }

  if (Object.hasOwn(sourceEnv, 'CLOUDFLARE_ZONE_ID')) {
    throw new Error('CLOUDFLARE_ZONE_ID must be unset for local profile-scoped commands.');
  }

  const version = runCf(['--profile', CF_PROFILE, '--version'], queryEnv).trim();
  if (version !== CF_VERSION) {
    throw new Error(`Local cf must resolve to the pinned version ${CF_VERSION}.`);
  }

  const hostname = await loadWorkerDomain();
  const zoneOwner = findZoneOwnerForHostname(hostname, listZones(queryEnv));
  assertLocalCredentialScope(zoneOwner, sourceEnv);

  const env = { ...sourceEnv, CLOUDFLARE_ACCOUNT_ID: zoneOwner.accountId };
  console.log('Local cf profile and active zone owner verified.');
  runCf(buildCfArgs(mode), env);
  console.log(mode === 'dry-run' ? 'Local cf dry-run passed.' : 'Local cf deployment completed.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const mode = process.argv[2];
    await runLocalCf(mode);
  } catch (error) {
    console.error(`Local cf command stopped: ${error.message}`);
    process.exitCode = 1;
  }
}
