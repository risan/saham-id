import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';

const DATA_DIR = path.resolve(process.cwd(), 'data');
// Raw CSV files compress to ~20-30%, so slice at 50 MB raw first, then split any zip over 20 MiB.
const MAX_RAW_CHUNK_BYTES = 50 * 1000 * 1000;
const SPLIT_ZIP_BYTES = 20 * 1024 * 1024;
const MAX_ZIP_BYTES = 24 * 1024 * 1024;

function collectFiles(directory) {
  if (!existsSync(directory)) {
    return [];
  }

  const files = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectFiles(entryPath));
    } else if (!entry.name.endsWith('.tmp')) {
      files.push(entryPath);
    }
  }

  return files.sort();
}

function splitBySize(files) {
  const groups = [];
  let currentBytes = 0;

  for (const file of files) {
    const bytes = statSync(file).size;

    if (groups.length === 0 || currentBytes + bytes > MAX_RAW_CHUNK_BYTES) {
      groups.push([]);
      currentBytes = 0;
    }

    groups.at(-1).push(file);
    currentBytes += bytes;
  }

  return groups;
}

function zipFiles(files) {
  const root = path.dirname(DATA_DIR);
  const entries = files.map((file) => [path.relative(root, file).split(path.sep).join('/'), readFileSync(file)]);

  return zipSync(Object.fromEntries(entries), { level: 9 });
}

function assertFitsLimit(zip, files) {
  if (zip.length > MAX_ZIP_BYTES) {
    throw new Error(`Zip of ${files.length} files is ${zip.length} bytes, over the ${MAX_ZIP_BYTES} byte limit (first file: ${files[0]})`);
  }
}

function splitUntilZipFits(files) {
  const zip = zipFiles(files);

  if (zip.length <= SPLIT_ZIP_BYTES) {
    return [{ files, zip }];
  }

  if (files.length === 1) {
    assertFitsLimit(zip, files);

    return [{ files, zip }];
  }

  const middle = Math.ceil(files.length / 2);

  return [...splitUntilZipFits(files.slice(0, middle)), ...splitUntilZipFits(files.slice(middle))];
}

function addSplitArchives(prefix, label, dir) {
  const files = collectFiles(dir);

  if (files.length === 0) {
    return [];
  }

  const parts = splitBySize(files).flatMap(splitUntilZipFits);

  return parts.map(({ files: partFiles, zip }, index) => ({
    name: parts.length === 1 ? prefix : `${prefix}-${index + 1}`,
    description: parts.length === 1 ? label : `${label} (part ${index + 1} of ${parts.length})`,
    files: partFiles,
    zip,
    bytes: zip.length,
  }));
}

let cachedArchives = null;

export function listArchives() {
  if (!cachedArchives) {
    const idxMeta = [
      path.join(DATA_DIR, 'idx', 'stocks.csv'),
      path.join(DATA_DIR, 'stock-codes.csv'),
    ].filter((file) => existsSync(file));

    const groups = [
      idxMeta.length > 0 ? { name: 'idx', description: 'data/idx/stocks.csv and data/stock-codes.csv', files: idxMeta } : null,
      ...addSplitArchives('idx-prices', 'data/idx/prices/ (IDX daily prices)', path.join(DATA_DIR, 'idx', 'prices')),
      ...addSplitArchives('yahoo-prices', 'data/yahoo/prices/ (Yahoo Finance daily history)', path.join(DATA_DIR, 'yahoo', 'prices')),
      ...addSplitArchives('corporate-actions', 'data/corporate-actions/ (dividends and splits)', path.join(DATA_DIR, 'corporate-actions')),
      ...addSplitArchives('indices', 'data/indices/ (IDX index levels)', path.join(DATA_DIR, 'indices')),
      ...addSplitArchives('financials', 'data/financials/ (quarterly and annual financial reports)', path.join(DATA_DIR, 'financials')),
      ...addSplitArchives('shareholders', 'data/shareholders/ (public float and KSEI investor types)', path.join(DATA_DIR, 'shareholders')),
    ].filter(Boolean);

    cachedArchives = groups.map((archive) => {
      const zip = archive.zip ?? zipFiles(archive.files);

      assertFitsLimit(zip, archive.files);

      return { ...archive, zip, bytes: zip.length };
    });
  }

  return cachedArchives;
}

export function zipArchive(archive) {
  return archive.zip ?? zipFiles(archive.files);
}
