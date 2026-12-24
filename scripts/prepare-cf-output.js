import { cp, lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'smol-toml';
import { buildRelease } from '../src/vendor/ooops/upload-maps.mjs';
import { assertExpectedBuildOutput } from './cf-target.js';

const BUILD_OUTPUT_VERSION = 'v1';
const SUPPORTED_CONFIG_FIELDS = new Set([
  'name',
  'main',
  'compatibility_date',
  'compatibility_flags',
  'routes',
  'assets',
  'previews',
  'workers_dev',
]);
const ASSET_CONFIG_FIELDS = new Map([
  ['html_handling', 'htmlHandling'],
  ['not_found_handling', 'notFoundHandling'],
  ['base_path', 'basePath'],
  ['run_worker_first', 'runWorkerFirst'],
]);

function resolveProjectPath(projectRoot, relativePath, label) {
  if (typeof relativePath !== 'string' || relativePath.length === 0) {
    throw new Error(`${label} must be a non-empty path.`);
  }

  const root = path.resolve(projectRoot);
  const resolved = path.resolve(root, relativePath);
  const relative = path.relative(root, resolved);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`${label} must remain inside the project root.`);
  }

  return resolved;
}

async function assertNoSymlinks(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    const details = await lstat(entryPath);

    if (details.isSymbolicLink()) {
      throw new Error('dist must not contain symlinks.');
    }

    if (details.isDirectory()) {
      await assertNoSymlinks(entryPath);
    } else if (!details.isFile()) {
      throw new Error('dist must contain only regular files and directories.');
    }
  }
}

async function countFiles(directory) {
  let count = 0;

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      count += await countFiles(entryPath);
    } else {
      count += 1;
    }
  }

  return count;
}

function validateConfig(config) {
  const unsupportedFields = Object.keys(config).filter((field) => !SUPPORTED_CONFIG_FIELDS.has(field));
  if (unsupportedFields.length > 0) {
    throw new Error(`Unsupported Wrangler configuration fields: ${unsupportedFields.join(', ')}.`);
  }

  if (config.name !== 'saham-id') {
    throw new Error('wrangler.toml must configure Worker saham-id.');
  }

  if (typeof config.compatibility_date !== 'string') {
    throw new Error('wrangler.toml must set compatibility_date.');
  }

  const routes = config.routes ?? [];
  if (routes.length !== 1 || routes[0]?.custom_domain !== true) {
    throw new Error('wrangler.toml must have exactly one custom-domain route.');
  }

  const domain = routes[0].pattern;
  if (typeof domain !== 'string' || !/^[a-z0-9.-]+$/i.test(domain) || domain.includes('..')) {
    throw new Error('The custom-domain route must be a hostname without a path or wildcard.');
  }

  const assetConfig = config.assets;
  if (assetConfig === undefined || typeof assetConfig !== 'object' || Array.isArray(assetConfig)) {
    throw new Error('wrangler.toml must configure an assets directory and binding.');
  }

  const assetFields = Object.keys(assetConfig).filter((field) => !['directory', 'binding', ...ASSET_CONFIG_FIELDS.keys()].includes(field));
  if (assetFields.length > 0) {
    throw new Error(`Unsupported Wrangler assets fields: ${assetFields.join(', ')}.`);
  }

  if (typeof assetConfig.binding !== 'string' || assetConfig.binding.length === 0) {
    throw new Error('wrangler.toml must name the static assets binding.');
  }

  if (config.compatibility_flags !== undefined && !Array.isArray(config.compatibility_flags)) {
    throw new Error('compatibility_flags must be an array.');
  }

  if (config.previews && Object.keys(config.previews).length > 0) {
    throw new Error('Preview configuration is not supported by this production packager.');
  }

  return {
    domain,
    assetBinding: assetConfig.binding,
    assetDirectory: assetConfig.directory,
  };
}

function toWorkerAssets(assetConfig) {
  const workerAssets = {};

  for (const [wranglerField, outputField] of ASSET_CONFIG_FIELDS) {
    if (Object.hasOwn(assetConfig, wranglerField)) {
      workerAssets[outputField] = assetConfig[wranglerField];
    }
  }

  return workerAssets;
}

// The Worker and every file that it imports, by the path from the folder of the Worker. Cloudflare takes them as
// they are, so nothing has to bundle them.
async function readModules(sourcePath) {
  const directory = path.dirname(sourcePath);
  const modules = new Map();
  const waiting = [sourcePath];

  while (waiting.length > 0) {
    const file = waiting.pop();
    const name = file === sourcePath ? 'index.js' : path.relative(directory, file).split(path.sep).join('/');

    if (modules.has(name)) {
      continue;
    }

    if (name.startsWith('..')) {
      throw new Error('The Worker may only import files from its own folder.');
    }

    const source = await readFile(file, 'utf8');
    modules.set(name, source);

    for (const [, specifier] of source.matchAll(/^\s*(?:import|export)\s(?:[^'";]*\sfrom\s+)?['"]([^'"]+)['"]/gm)) {
      if (!specifier.startsWith('.')) {
        throw new Error(`The Worker may only import files, not the package ${specifier}.`);
      }

      waiting.push(path.resolve(path.dirname(file), specifier));
    }
  }

  return modules;
}

// Only a build of `main` in Workers Builds. With a release, the Worker reports its errors.
function liveRelease(env) {
  return env.WORKERS_CI === '1' && env.WORKERS_CI_BRANCH === 'main' ? buildRelease(env) : undefined;
}

export async function prepareBuildOutput(projectRoot = process.cwd(), env = process.env) {
  const root = path.resolve(projectRoot);
  const wranglerPath = path.join(root, 'wrangler.toml');
  const sourceConfig = parse(await readFile(wranglerPath, 'utf8'));
  const { domain, assetBinding, assetDirectory } = validateConfig(sourceConfig);
  const sourcePath = resolveProjectPath(root, sourceConfig.main, 'main');
  const distPath = resolveProjectPath(root, assetDirectory, 'assets.directory');
  const modules = await readModules(sourcePath);
  const release = liveRelease(env);

  await assertNoSymlinks(distPath);

  const outputDir = path.join(root, '.cloudflare', 'output', BUILD_OUTPUT_VERSION);
  const workerDir = path.join(outputDir, 'workers', 'default');
  const bundleDir = path.join(workerDir, 'bundle');
  const assetsDir = path.join(workerDir, 'assets');

  const workerConfig = {
    name: sourceConfig.name,
    compatibilityDate: sourceConfig.compatibility_date,
    assets: toWorkerAssets(sourceConfig.assets),
    env: {
      [assetBinding]: { type: 'assets' },
      ...(release && { OOOPS_RELEASE: { type: 'text', value: release } }),
    },
    domains: [domain],
    workersDev: false,
    manifest: {
      type: 'complete',
      mainModule: 'index.js',
      modules: Object.fromEntries([...modules.keys()].map((name) => [name, { type: 'esm' }])),
    },
  };

  assertExpectedBuildOutput(workerConfig);

  if (sourceConfig.compatibility_flags) {
    workerConfig.compatibilityFlags = sourceConfig.compatibility_flags;
  }

  await rm(outputDir, { recursive: true, force: true });
  await mkdir(bundleDir, { recursive: true });
  await writeFile(path.join(outputDir, 'config.json'), `${JSON.stringify({ buildContext: { isPreview: false } }, null, 2)}\n`);
  await writeFile(path.join(workerDir, 'worker.config.json'), `${JSON.stringify(workerConfig, null, 2)}\n`);

  for (const [name, source] of modules) {
    await mkdir(path.dirname(path.join(bundleDir, name)), { recursive: true });
    await writeFile(path.join(bundleDir, name), source);
  }

  await cp(distPath, assetsDir, { recursive: true, dereference: true });

  return {
    outputDir,
    workerName: workerConfig.name,
    domains: workerConfig.domains,
    assetCount: await countFiles(assetsDir),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const result = await prepareBuildOutput();
    console.log(`Prepared Cloudflare Build Output ${BUILD_OUTPUT_VERSION}: ${result.assetCount} assets.`);
  } catch (error) {
    console.error(`Unable to prepare Cloudflare Build Output: ${error.message}`);
    process.exitCode = 1;
  }
}
