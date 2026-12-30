import { workerClient } from '../vendor/pagepatrol/worker.js';
import { ENDPOINT, KEY } from './errors.js';

// Errors of the Worker go to PagePatrol too. Only the package for the live site has a release (scripts/prepare-cf-output.js).
export function workerErrors({ OOOPS_RELEASE: release }) {
  return workerClient({
    endpoint: release ? ENDPOINT : '',
    key: KEY,
    release,
    environment: 'production',
    redact: true,
  });
}
