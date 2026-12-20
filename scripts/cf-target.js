import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const EXPECTED_WORKER = 'saham-id';
export const EXPECTED_DOMAIN = 'saham.risanb.com';

export function assertExpectedBuildOutput(config) {
  if (config?.name !== EXPECTED_WORKER || config?.workersDev !== false) {
    throw new Error('Build Output Worker scope is not the expected production target.');
  }

  if (Array.isArray(config.domains) !== true
    || config.domains.length !== 1
    || config.domains[0] !== EXPECTED_DOMAIN) {
    throw new Error('Build Output must contain the exact production domain.');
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
