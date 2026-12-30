/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Three groups of cases. The first argument is the number of files in the haste
 * map. The second picks one group, all run without it.
 *
 * `build` measures what a reported removal costs `buildHasteMap`. A removal
 * makes it discard `map`/`mocks` and walk every tracked file; without one it
 * walks only `changedFiles`. Both runs do the same useful work — one changed
 * file — so the gap between them is the price of the full pass.
 *
 * This group does not touch the disk: every file is already `visited` with its
 * haste name in `map`, which is the case the shortcut in `processFile` is built
 * for.
 *
 * `crawl` measures `nodeCrawl` over generated files, with the native `find` and
 * with the Node walker. Every crawl starts from an empty haste map, as a run
 * without a cache does. The files are in the OS file cache. On top of the files
 * it has to find, the crawl has to skip about as many again: half of them in
 * `node_modules`, the rest by an ignore pattern or by extension.
 *
 * `cache` measures `CacheManager` writing and reading a haste map with that many
 * files.
 *
 * Edits to this package need no build: this reads `src` through babel, because
 * the classes are internal and the built entry point does not expose them. The
 * other packages load from `build/`, so run `yarn build:js` once first.
 *
 * To start the test, run:
 *   node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 1000
 *   node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 100000 build
 *   node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 10000 crawl
 *
 * `build` with one removal, measured on an M-series laptop, median of 5, with
 * deep paths:
 *
 *      1 000 files    0.4 ms
 *     10 000 files    6.2 ms
 *    100 000 files   ~60 ms
 *
 * Handling removals incrementally instead was considered and dropped: ~60 ms
 * once at startup, on runs that saw a deletion, did not justify trusting the
 * cached `map`/`mocks` rather than re-deriving them. Re-run this before
 * revisiting that.
 */

import * as assert from 'node:assert';
import * as diagnosticsChannel from 'node:diagnostics_channel';
import {createRequire} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {type BenchNode, Suite} from 'bench-node';
import fs from 'graceful-fs';
import {escapePathForRegex} from 'jest-regex-util';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';
import type {FileMetaData, InternalHasteMap} from '../src/types';

const require = createRequire(import.meta.url);
require('@babel/register')({
  cwd: path.resolve(import.meta.dirname, '../../..'),
  extensions: ['.ts', '.js'],
});
const {default: H} =
  require('../src/constants') as typeof import('../src/constants');
const {nodeCrawl} =
  require('../src/crawlers/node') as typeof import('../src/crawlers/node');
const {CacheManager} =
  require('../src/lib/CacheManager') as typeof import('../src/lib/CacheManager');
const {FileProcessor} =
  require('../src/lib/FileProcessor') as typeof import('../src/lib/FileProcessor');
const {WorkerPool} =
  require('../src/lib/WorkerPool') as typeof import('../src/lib/WorkerPool');
const {buildIgnoreMatcher} =
  require('../src/lib/buildIgnoreMatcher') as typeof import('../src/lib/buildIgnoreMatcher');
const {createEmptyMap} =
  require('../src/lib/util') as typeof import('../src/lib/util');

assert.ok(process.argv[2], 'Pass the number of files');

const GROUPS = ['build', 'crawl', 'cache'];

const fileCount = Number(process.argv[2]);
const onlyGroup = process.argv[3];
assert.ok(
  !onlyGroup || GROUPS.includes(onlyGroup),
  `Unknown group "${onlyGroup}", pass one of: ${GROUPS.join(', ')}`,
);

const ROOT = path.join(path.sep, 'root');

function makeOptions() {
  return {
    computeDependencies: true,
    computeSha1: false,
    dependencyExtractor: null,
    hasteImplModulePath: undefined,
    // Real runs configure this, and it is tested per file, so keep the cost in.
    mocksPattern: /[/\\]__mocks__[/\\]/,
    platforms: [],
    retainAllFiles: false,
    rootDir: ROOT,
    skipPackageJson: false,
    throwOnModuleCollision: false,
  };
}

// Every file is visited and present in `map`, so `processFile` returns without
// dispatching to a worker, and buildHasteMap leaves an equivalent haste map.
function makeHasteMap(): InternalHasteMap {
  const files: InternalHasteMap['files'] = new Map();
  const map: InternalHasteMap['map'] = new Map();

  for (let i = 0; i < fileCount; i++) {
    const relativeFilePath = path.join(
      'packages',
      `pkg${i % 50}`,
      'src',
      'components',
      `module${i}.js`,
    );
    const moduleName = `module${i}`;
    files.set(relativeFilePath, [moduleName, 1000 + i, 42, 1, '', null]);
    map.set(moduleName, {g: [relativeFilePath, 0]});
  }

  return {
    clocks: new Map(),
    duplicates: new Map(),
    files,
    map,
    mockDuplicates: new Map(),
    mocks: new Map(),
  };
}

function createBenchmark(withRemoval: boolean) {
  const hasteMap = makeHasteMap();
  const [firstFile, firstMetadata] = hasteMap.files.entries().next().value!;
  const changedFiles = new Map([[firstFile, firstMetadata]]);
  // A removal only has to be reported to trigger the full pass; the file is
  // already absent from `files`, exactly as the crawlers leave it.
  const removedFiles = new Map<string, FileMetaData>(
    withRemoval
      ? [[path.join('src', 'gone.js'), ['gone', 1, 42, 1, '', null]]]
      : [],
  );

  const fileProcessor = new FileProcessor(
    makeOptions(),
    console,
    new WorkerPool({
      maxWorkers: 1,
      workerPath: require.resolve('../src/worker'),
    }),
  );

  return async () => {
    const result = await fileProcessor.buildHasteMap(
      {changedFiles, hasteMap, removedFiles},
      () => {},
    );

    // Guard against timing a no-op: the surviving files must still be mapped.
    assert.strictEqual(result.map.size, fileCount);
  };
}

function report(results: Array<BenchNode.BenchmarkResult>) {
  const [withoutRemoval, withRemoval] = results.map(
    ({opsSec}) => 1000 / opsSec!,
  );

  console.log('-'.repeat(75));
  console.log(`mean over ${fileCount} files`);
  console.log(
    'one changed file, no removal:',
    `${withoutRemoval.toFixed(4)} ms`,
  );
  console.log('one changed file, one removal:', `${withRemoval.toFixed(1)} ms`);

  console.log('-'.repeat(75));
  console.log(
    'cost of the full pass a removal forces:',
    `${(withRemoval - withoutRemoval).toFixed(1)} ms`,
  );
}

function writeFile(filePath: string) {
  fs.mkdirSync(path.dirname(filePath), {recursive: true});
  fs.writeFileSync(filePath, '');
}

function writeFiles(root: string) {
  const wantedFiles = new Set(makeHasteMap().files.keys());
  for (const relativeFilePath of wantedFiles) {
    writeFile(path.join(root, relativeFilePath));
  }

  for (let i = 0; i < fileCount; i += 2) {
    writeFile(
      path.join(root, 'node_modules', `dep${i % 100}`, 'lib', `file${i}.js`),
    );
  }
  for (let i = 0; i < fileCount; i += 4) {
    const packageDirectory = path.join(root, 'packages', `pkg${i % 50}`);
    writeFile(path.join(packageDirectory, 'dist', `module${i}.js`));
    writeFile(
      path.join(packageDirectory, 'src', 'components', `module${i}.css`),
    );
  }

  return wantedFiles;
}

// `HasteMap` adds the version control directories to the configured pattern.
const ignorePattern = new RegExp(
  ['dist', '.git', '.hg', '.sl']
    .map(name => escapePathForRegex(path.sep + name + path.sep))
    .join('|'),
);

async function crawl(root: string, forceNodeFilesystemAPI: boolean) {
  const {hasteMap} = await nodeCrawl({
    computeSha1: false,
    console,
    data: createEmptyMap(),
    enableSymlinks: false,
    extensions: ['js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx', 'json'],
    forceNodeFilesystemAPI,
    ignore: buildIgnoreMatcher(ignorePattern, false),
    retainAllFiles: false,
    rootDir: root,
    roots: [root],
    watchmanSockname: undefined,
  });

  assert.strictEqual(hasteMap.files.size, fileCount);
  return hasteMap.files;
}

// Together with the count that `crawl` checks, this proves an exact match.
async function assertFindsOnlyWantedFiles(
  root: string,
  forceNodeFilesystemAPI: boolean,
  wantedFiles: Set<string>,
) {
  const files = await crawl(root, forceNodeFilesystemAPI);
  const unexpectedFile = files.keys().find(file => !wantedFiles.has(file));
  assert.strictEqual(unexpectedFile, undefined);
}

// `nodeCrawl` falls back to the Node walker without saying so when `find` lacks
// the predicates it needs, as on Windows. The first crawl of the process spawns
// `find` to probe it, so this has to run after another native crawl.
async function usesNativeFind(root: string) {
  let spawned = false;
  const onSpawn = () => {
    spawned = true;
  };
  diagnosticsChannel.subscribe('child_process', onSpawn);
  await crawl(root, false);
  diagnosticsChannel.unsubscribe('child_process', onSpawn);
  return spawned;
}

async function addCrawlBenchmarks(suite: Suite, root: string) {
  const wantedFiles = writeFiles(root);
  await assertFindsOnlyWantedFiles(root, false, wantedFiles);
  await assertFindsOnlyWantedFiles(root, true, wantedFiles);

  if (await usesNativeFind(root)) {
    suite.add(`crawl ${fileCount} files, native find`, async () => {
      await crawl(root, false);
    });
  } else {
    console.log('Skipping the native find crawl: `find` is not supported here');
  }
  suite.add(`crawl ${fileCount} files, Node walker`, async () => {
    await crawl(root, true);
  });
}

function addCacheBenchmarks(suite: Suite, root: string) {
  const hasteMap = makeHasteMap();
  // Without a `hasteImpl`, only `package.json` files have a haste name.
  hasteMap.map.clear();
  // Dependency names take up much of a real cache.
  let index = 0;
  for (const metadata of hasteMap.files.values()) {
    metadata[H.ID] = '';
    metadata[H.DEPENDENCIES] = [
      'react',
      `./module${index + 1}`,
      `../utils/helper${index}`,
    ].join(H.DEPENDENCY_DELIM);
    index++;
  }

  const written = new CacheManager(path.join(root, 'written-cache'));
  written.persist(hasteMap);
  assert.deepStrictEqual(written.read(), hasteMap);
  suite.add(`persist a cache of ${fileCount} files`, () => {
    written.persist(hasteMap);
  });

  const cached = new CacheManager(path.join(root, 'read-cache'));
  cached.persist(hasteMap);
  suite.add(`read a cache of ${fileCount} files`, () => {
    // A failed read returns an empty map instead of throwing.
    assert.strictEqual(cached.read().files.size, fileCount);
  });
}

if (!onlyGroup || onlyGroup === 'build') {
  const suite = new Suite({reporter: report});
  suite.add('no removal', createBenchmark(false));
  suite.add('one removal', createBenchmark(true));
  await suite.run();
}

if (onlyGroup !== 'build') {
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'jest-haste-map-benchmark-'),
  );

  try {
    const suite = new Suite({reporter: createTableReporter('ms')});
    if (!onlyGroup || onlyGroup === 'crawl') {
      await addCrawlBenchmarks(suite, path.join(temporaryDirectory, 'files'));
    }
    if (!onlyGroup || onlyGroup === 'cache') {
      addCacheBenchmarks(suite, temporaryDirectory);
    }
    await suite.run();
  } finally {
    fs.rmSync(temporaryDirectory, {force: true, recursive: true});
  }
}
