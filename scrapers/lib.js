import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const MAX_ATTEMPTS = 5;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class HttpError extends Error {
  constructor(url, status, message) {
    super(`GET ${url} failed with ${status}: ${message}`);
    this.status = status;
  }
}

// Timeouts, dropped connections, and truncated bodies are worth a retry too. An error with `retryable = false` is not.
export const withRetries = async (task) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      const retryable = error.retryable !== false && (!(error instanceof HttpError) || error.status === 429 || error.status >= 500);

      if (!retryable || attempt === MAX_ATTEMPTS) {
        throw error;
      }

      await sleep(2 ** attempt * 1000);
    }
  }
};

// A GET that retries, waits `delayMs` after every request, and returns the body text. Each source brings its own
// headers and limits.
export const createTextFetcher = ({ headers, timeoutMs, delayMs }) => {
  let requestCount = 0;

  const fetchText = (url) => withRetries(async () => {
    requestCount++;

    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });

      if (!response.ok) {
        throw new HttpError(url, response.status, response.statusText);
      }

      return await response.text();
    } finally {
      await sleep(delayMs);
    }
  });

  return { fetchText, getRequestCount: () => requestCount };
};

// Write to a temporary file first, so an interrupted run never leaves a half-written file.
export const writeFileAtomic = async (file, text) => {
  const temporaryFile = `${file}.tmp`;

  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(temporaryFile, text);
  await fs.rename(temporaryFile, file);
};

export const readPendingRange = async (file) => {
  try {
    const range = JSON.parse(await fs.readFile(file, 'utf8'));

    if (!/^\d{4}-\d{2}-\d{2}$/.test(range?.from ?? '')) {
      throw new Error(`Pending range in ${file} has an invalid start date`);
    }

    return range;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
};

export const writePendingRange = async (file, range) => {
  await writeFileAtomic(file, `${JSON.stringify(range)}\n`);
};

export const clearPendingRange = async (file) => {
  await fs.rm(file, { force: true });
};

// Reads the files of a zip with node:zlib; handles stored and deflate entries.
export const unzipText = (buffer) => {
  const endOffset = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));

  if (endOffset === -1) {
    throw new Error('Not a valid zip archive');
  }

  const entryCount = buffer.readUInt16LE(endOffset + 10);
  let offset = buffer.readUInt32LE(endOffset + 16);
  const files = [];

  for (let entry = 0; entry < entryCount; entry++) {
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    const dataStart = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    const data = buffer.subarray(dataStart, dataStart + compressedSize);

    files.push({ name, text: (method === 0 ? data : zlib.inflateRawSync(data)).toString('utf8') });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return files;
};

const toCsvCell = (value) => {
  const text = value === null || value === undefined ? '' : String(value);

  if (/[",\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }

  return text;
};

export const toCsv = (header, rows) => [header, ...rows].map((row) => row.map(toCsvCell).join(',')).join('\n') + '\n';

// Handles quoted fields with commas, escaped quotes, and line breaks.
const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
};

// Rows without the header line. A missing file counts as no rows.
export const readCsvRows = async (file) => {
  try {
    return parseCsv(await fs.readFile(file, 'utf8')).slice(1);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
};

// Rows as objects keyed by the header line. A missing file counts as no rows.
export const readCsvRecords = async (file) => {
  try {
    const [header, ...rows] = parseCsv(await fs.readFile(file, 'utf8'));

    return rows.map((row) => Object.fromEntries(header.map((column, index) => [column, row[index] ?? ''])));
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
};

// A new row replaces the stored row of the same date, column by column. A missing value in a new row
// never erases the stored value of that column.
export const mergeRowsByDate = (storedRows, newRows) => {
  const rowsByDate = new Map(storedRows.map((row) => [row[0], row]));

  for (const row of newRows) {
    const storedRow = rowsByDate.get(row[0]);

    rowsByDate.set(row[0], storedRow ? row.map((value, column) => (value === '' ? storedRow[column] ?? '' : value)) : row);
  }

  return [...rowsByDate.values()].sort((a, b) => a[0].localeCompare(b[0]));
};

// Runs `worker` over `items` with a fixed number of parallel workers.
// Returns one message per item that threw, so one bad item never stops the run.
export const runPool = async ({ items, worker, concurrency, label, describeItem }) => {
  let next = 0;
  let done = 0;
  const failures = [];

  const runWorker = async () => {
    while (next < items.length) {
      const item = items[next++];

      try {
        await worker(item);
      } catch (error) {
        failures.push(`${describeItem(item)}: ${error.message}`);
      }

      done++;

      if (done % 100 === 0 || done === items.length) {
        console.log(`${label}: ${done}/${items.length}`);
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, runWorker));

  return failures;
};

// Wraps a worker so it stops taking work once `limit` calls in a row were refused with HTTP 403.
// A site that blocks this network refuses every request, so asking on would only waste the run.
export const stopAfterForbidden = (worker, limit) => {
  let forbiddenInARow = 0;

  const guardedWorker = async (item) => {
    if (forbiddenInARow >= limit) {
      return;
    }

    try {
      await worker(item);
      forbiddenInARow = 0;
    } catch (error) {
      forbiddenInARow = error instanceof HttpError && error.status === 403 ? forbiddenInARow + 1 : 0;

      throw error;
    }
  };

  return { worker: guardedWorker, hasStopped: () => forbiddenInARow >= limit };
};

const FAILURE_TOLERANCE = 0.05;

// A few transient failures are retried by the next run, so they only warn. The run fails
// when more than 5% of the attempted items failed, which means something real is wrong.
export const reportFailures = (failures, attemptedCount) => {
  if (failures.length === 0) {
    return;
  }

  const summary = `${failures.length} of ${attemptedCount} items failed`;

  if (failures.length > attemptedCount * FAILURE_TOLERANCE) {
    console.error(`${summary}:\n${failures.join('\n')}`);
    process.exitCode = 1;

    return;
  }

  console.log(`::warning::${summary}; they are retried next run`);
  console.log(failures.join('\n'));
};

export const decodeHtml = (text) => text
  .replaceAll('&quot;', '"')
  .replaceAll('&#039;', "'")
  .replaceAll('&#39;', "'")
  .replaceAll('&lt;', '<')
  .replaceAll('&gt;', '>')
  .replaceAll('&amp;', '&')
  .trim();

// Every field of the page's form that a browser would send, except the buttons.
export const readFormFields = (html) => {
  const fields = new URLSearchParams();

  for (const [tag] of html.matchAll(/<input[^>]*>/g)) {
    const name = tag.match(/name="([^"]+)"/)?.[1];
    const type = tag.match(/type="([^"]+)"/)?.[1];

    if (name && !['submit', 'button', 'image', 'checkbox', 'radio'].includes(type)) {
      fields.set(name, decodeHtml(tag.match(/value="([^"]*)"/)?.[1] ?? ''));
    }
  }

  return fields;
};
