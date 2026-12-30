import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const EXPECTED_WORKER = 'saham-id';
export const EXPECTED_DOMAIN = 'saham.datatins.com';
const EXPECTED_BINDINGS = ['ASSETS', 'OOOPS_RELEASE'];

export function assertExpectedBuildOutput(config) {
  if (config?.name !== EXPECTED_WORKER || config?.workersDev !== false) {
    throw new Error('Build Output Worker scope is not the expected production target.');
  }

  if (Array.isArray(config.domains) !== true
    || config.domains.length !== 1
    || config.domains[0] !== EXPECTED_DOMAIN) {
    throw new Error('Build Output must contain the exact production domain.');
  }

  // A route is a trigger too, so this also keeps the Worker off every other address.
  if (config.triggers?.length > 0) {
    throw new Error('Build Output must not contain routes or other triggers.');
  }

  const unexpected = Object.keys(config.env ?? {}).filter((name) => !EXPECTED_BINDINGS.includes(name));
  if (unexpected.length > 0) {
    throw new Error(`Build Output has unexpected bindings: ${unexpected.join(', ')}.`);
  }

  return EXPECTED_DOMAIN;
}

export async function readExpectedBuildOutput(projectRoot = process.cwd()) {
  const configPath = path.join(
    projectRoot,
    '.cloudflare',
    'output',
    'v1',
    'workers',
    'default',
    'worker.config.json',
  );

  let config;
  try {
    config = JSON.parse(await readFile(configPath, 'utf8'));
  } catch {
    throw new Error('Build Output is missing or invalid; run npm run cf:package first.');
  }

  assertExpectedBuildOutput(config);
  return config;
}

export function buildCfCiArgs() {
  return ['deploy', '--prebuilt', '--provision=false'];
}

export function cfExecutable(projectRoot = process.cwd()) {
  return path.join(projectRoot, 'node_modules', '.bin', 'cf');
}
