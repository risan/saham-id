import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

// Cloudflare's free plan allows 20,000 files per deployment and 25 MiB per file.
const MAX_FILES = 19000;
const MAX_FILE_BYTES = 24 * 1024 * 1024;
// Cloudflare allows 2,000 static redirects in _redirects.
const MAX_REDIRECTS = 2000;
const WARN_REDIRECTS = 1800;
const DIST_DIR = 'dist';

function listFiles(dir) {
  const files = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...listFiles(entryPath));
    } else {
      files.push(entryPath);
    }
  }

  return files;
}

const files = listFiles(DIST_DIR);
const sourceMaps = files.filter((file) => file.endsWith('.map'));
const oversized = files.filter((file) => statSync(file).size > MAX_FILE_BYTES);

console.log(`${DIST_DIR}/ has ${files.length} files (limit ${MAX_FILES}).`);

if (files.length > MAX_FILES) {
  console.error(`Too many files: ${files.length} > ${MAX_FILES}. Cloudflare's free plan allows 20,000 files per deployment.`);
  process.exit(1);
}

const redirectCount = (existsSync(path.join(DIST_DIR, '_redirects')) ? readFileSync(path.join(DIST_DIR, '_redirects'), 'utf8') : '').split('\n').filter((line) => line.trim() !== '').length;

console.log(`${DIST_DIR}/_redirects has ${redirectCount} redirects (limit ${MAX_REDIRECTS}).`);

if (redirectCount > MAX_REDIRECTS) {
  console.error(`Too many redirects: ${redirectCount} > ${MAX_REDIRECTS}.`);
  process.exit(1);
}

if (redirectCount > WARN_REDIRECTS) {
  console.warn(`Close to the redirect limit: ${redirectCount} of ${MAX_REDIRECTS}. Each retired code costs one line (four for one with no current stock).`);
}

// Cloudflare serves the nearest 404.html up the path, one per language.
for (const notFoundPage of ['404.html', 'en/404.html']) {
  if (!existsSync(path.join(DIST_DIR, notFoundPage))) {
    console.error(`${DIST_DIR}/${notFoundPage} is missing.`);
    process.exit(1);
  }
}

// Pagepulse counts the visits, and lists the broken links that lead to a 404 page.
for (const [page, isMissing] of [['index.html', false], ['en/index.html', false], ['404.html', true], ['en/404.html', true]]) {
  const tag = /<script[^>]* src="https:\/\/stats\.risanb\.com\/script\.js"[^>]*>/.exec(readFileSync(path.join(DIST_DIR, page), 'utf8'))?.[0] ?? '';

  if (!tag.includes('data-site="saham.risanb.com"') || tag.includes('data-missing') !== isMissing || tag.includes('data-auto="false"') !== isMissing) {
    console.error(`${DIST_DIR}/${page} does not have the right Pagepulse script.`);
    process.exit(1);
  }
}

if (sourceMaps.length > 0) {
  console.error(`Source maps must not be public:\n${sourceMaps.join('\n')}`);
  process.exit(1);
}

if (oversized.length > 0) {
  console.error(`Files over 24 MiB (Cloudflare's limit is 25 MiB per file):\n${oversized.join('\n')}`);
  process.exit(1);
}
