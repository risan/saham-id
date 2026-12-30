import { cp, lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import cloudflareConfig from '../cloudflare.config.ts';
import { buildRelease } from '../src/vendor/pagepatrol/upload-maps.mjs';
import { assertExpectedBuildOutput } from './cf-target.js';

const BUILD_OUTPUT_VERSION = 'v1';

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

    for (const [, specifier] of source.matchAll(/^\s*(?:import\b|export\s*[{*])[^'";=]*['"]([^'"]+)['"]/gm)) {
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

export async function prepareBuildOutput(projectRoot = process.cwd(), env = process.env, worker = cloudflareConfig.worker) {
  const root = path.resolve(projectRoot);
  const { entrypoint, ...settings } = worker;
  const distPath = path.join(root, 'dist');
  const modules = await readModules(path.join(root, entrypoint));
  const release = liveRelease(env);

  await assertNoSymlinks(distPath);

  const outputDir = path.join(root, '.cloudflare', 'output', BUILD_OUTPUT_VERSION);
  const workerDir = path.join(outputDir, 'workers', 'default');
  const bundleDir = path.join(workerDir, 'bundle');
  const assetsDir = path.join(workerDir, 'assets');

  const workerConfig = {
    ...settings,
    env: {
      ...settings.env,
      ...(release && { OOOPS_RELEASE: { type: 'text', value: release } }),
    },
    manifest: {
      type: 'complete',
      mainModule: 'index.js',
      modules: Object.fromEntries([...modules.keys()].map((name) => [name, { type: 'esm' }])),
    },
  };

  assertExpectedBuildOutput(workerConfig);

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
