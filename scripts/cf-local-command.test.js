import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertLocalCredentialScope,
  buildCfArgs,
} from './cf-local-command.js';
import { findZoneOwnerForHostname, parseJsonOutput } from './cf-zone.js';

test('selects the most specific active zone and its owner for the configured hostname', () => {
  const zones = [
    { name: 'example.test', status: 'active', account: { id: 'owner-parent' } },
    { name: 'app.example.test', status: 'active', account: { id: 'owner-specific' } },
  ];

  assert.deepEqual(findZoneOwnerForHostname('app.example.test', zones), {
    zoneName: 'app.example.test',
    accountId: 'owner-specific',
  });
});

test('fails closed when the best-matching zone is inactive or ambiguous', () => {
  const inactive = [
    { name: 'app.example.test', status: 'pending', account: { id: 'owner-a' } },
    { name: 'example.test', status: 'active', account: { id: 'owner-b' } },
  ];
  const ambiguous = [
    { name: 'example.test', status: 'active', account: { id: 'owner-a' } },
    { name: 'example.test', status: 'active', account: { id: 'owner-b' } },
  ];

  assert.throws(() => findZoneOwnerForHostname('app.example.test', inactive), /not active/);
  assert.throws(() => findZoneOwnerForHostname('app.example.test', ambiguous), /ambiguous/);
});

test('rejects mismatched account selection and API-token environment overrides', () => {
  const owner = { accountId: 'owner-a' };

  assert.doesNotThrow(() => assertLocalCredentialScope(owner, {}));
  assert.doesNotThrow(() => assertLocalCredentialScope(owner, { CLOUDFLARE_ACCOUNT_ID: 'owner-a' }));
  assert.throws(() => assertLocalCredentialScope(owner, { CLOUDFLARE_ACCOUNT_ID: 'owner-b' }), /does not own/);
  assert.throws(() => assertLocalCredentialScope(owner, { CLOUDFLARE_API_TOKEN: '' }), /must be unset/);
});

test('local Cloudflare actions always use the risan profile and prebuilt output', () => {
  assert.deepEqual(buildCfArgs('dry-run'), [
    '--profile', 'risan', 'deploy', '--prebuilt', '--provision=false', '--dry-run',
  ]);
  assert.deepEqual(buildCfArgs('deploy'), [
    '--profile', 'risan', 'deploy', '--prebuilt', '--provision=false',
  ]);
});

test('parses zone JSON after a result_info prefix', () => {
  assert.deepEqual(parseJsonOutput('result_info: page 1 of 1\n[{"name":"sample.test"}]'), [
    { name: 'sample.test' },
  ]);
});
