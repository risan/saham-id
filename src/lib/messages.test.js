import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const load = (locale) => Object.keys(JSON.parse(readFileSync(`messages/${locale}.json`, 'utf8'))).filter((key) => key !== '$schema');

const sourceFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      return entry.name === 'paraglide' ? [] : sourceFiles(file);
    }

    return /\.(astro|js)$/.test(entry.name) && !entry.name.endsWith('.test.js') ? [file] : [];
  });

test('both languages have the same message keys', () => {
  assert.deepEqual(load('id').sort(), load('en').sort());
});

test('every message key is used in the source', () => {
  const source = sourceFiles('src').map((file) => readFileSync(file, 'utf8')).join('\n');
  const unused = load('id').filter((key) => !source.includes(`m.${key}(`));

  assert.deepEqual(unused, []);
});

test('every used message key exists', () => {
  const source = sourceFiles('src').map((file) => readFileSync(file, 'utf8')).join('\n');
  const used = [...source.matchAll(/\bm\.([a-z0-9_]+)\(/g)].map((match) => match[1]);
  const known = new Set(load('id'));

  assert.deepEqual([...new Set(used)].filter((key) => !known.has(key)), []);
});
