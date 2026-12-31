/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Five groups of cases. The first argument is the number of files in the haste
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
 * with the Node walker. These start from an empty haste map, as a run without a
 * cache does. Two more start from the files of an earlier crawl, with none and
 * with 1 % of them changed since. Those use only the Node walker, because both
 * walkers share the code that compares with the cache. The files are in the OS
 * file cache. On top of the files it has to find, the crawl has to skip about as
 * many again: half of them in `node_modules`, the rest by an ignore pattern or
 * by extension. One more case adds a tree of ignored directories with as many
 * files as the crawl has to find, as build output has.
 *
 * `cache` measures `CacheManager` writing and reading a haste map with that many
 * files.
 *
 * `watch` measures how long `ChangeQueue` takes to work through a burst of
 * events. After a restart of the Watchman server, it gets an `add` for every
 * file, tracked or not, and has to drop all but one. After a `git checkout`, it
 * gets events for the removed and the new directories and for the files in them,
 * and has to find the tracked files in each removed directory.
 *
 * `extract` measures the default dependency extractor on a small and a large
 * generated module. It ignores the number of files.
 *
 * Edits to this package need no build: this reads `src` through babel, because
 * the classes are internal and the built entry point does not expose them. The
 * other packages load from `build/`, so run `yarn build:js` once first.
 *
 * To start the test, run:
 *   node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 1000
 *   node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 100000 build
 *   node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 10000 crawl
 *   node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 10000 watch
 *   node --allow-natives-syntax packages/jest-haste-map/__benchmarks__/test.mts 1000 extract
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
import fs, {type Stats} from 'graceful-fs';
import {escapePathForRegex} from 'jest-regex-util';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';
import {getMean} from '../../../benchmarks/getMean.mts';
import {reportResult} from '../../../benchmarks/reportResult.mts';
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
const {buildDirectoryIgnoreMatcher, buildIgnoreMatcher} =
  require('../src/lib/buildIgnoreMatcher') as typeof import('../src/lib/buildIgnoreMatcher');
const {extractor} =
  require('../src/lib/dependencyExtractor') as typeof import('../src/lib/dependencyExtractor');
const {createEmptyMap} =
  require('../src/lib/util') as typeof import('../src/lib/util');
const {ChangeQueue} =
  require('../src/watchers/ChangeQueue') as typeof import('../src/watchers/ChangeQueue');

assert.ok(process.argv[2], 'Pass the number of files');

const GROUPS = ['build', 'crawl', 'cache', 'watch', 'extract'];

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

function getModulePath(index: number) {
  return path.join(
    'packages',
    `pkg${index % 50}`,
    'src',
    'components',
    `module${index}.js`,
  );
}

// Every file is visited and present in `map`, so `processFile` returns without
// dispatching to a worker, and buildHasteMap leaves an equivalent haste map.
function makeHasteMap(getFilePath = getModulePath): InternalHasteMap {
  const files: InternalHasteMap['files'] = new Map();
  const map: InternalHasteMap['map'] = new Map();

  for (let i = 0; i < fileCount; i++) {
    const relativeFilePath = getFilePath(i);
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

// Without a `hasteImpl`, only `package.json` files have a haste name.
function makeHasteMapWithoutNames(getFilePath = getModulePath) {
  const hasteMap = makeHasteMap(getFilePath);
  hasteMap.map.clear();
  for (const metadata of hasteMap.files.values()) {
    metadata[H.ID] = '';
  }
  return hasteMap;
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

  for (const result of results) {
    reportResult({
      name: `build ${fileCount} files, ${result.name}`,
      unit: 'ms',
      value: getMean(result) / 1e6,
    });
  }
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
  ['dist', 'build', '.git', '.hg', '.sl']
    .map(name => escapePathForRegex(path.sep + name + path.sep))
    .join('|'),
);

const ignoreInCrawl = buildIgnoreMatcher(ignorePattern, false);
// Watch mode reports files in `node_modules`, which the crawl skips.
const ignoreInWatch = buildIgnoreMatcher(ignorePattern, true);

async function crawl(
  root: string,
  forceNodeFilesystemAPI: boolean,
  cachedFiles: InternalHasteMap['files'] = new Map(),
) {
  const {hasteMap, removedFiles} = await nodeCrawl({
    computeSha1: false,
    console,
    // `nodeCrawl` replaces `files` on this object, and leaves the old map as is.
    data: {...createEmptyMap(), files: cachedFiles},
    enableSymlinks: false,
    extensions: ['js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx', 'json'],
    forceNodeFilesystemAPI,
    ignore: ignoreInCrawl,
    ignoreDirectory: buildDirectoryIgnoreMatcher(ignorePattern),
    retainAllFiles: false,
    rootDir: root,
    roots: [root],
    watchmanSockname: undefined,
  });

  assert.strictEqual(hasteMap.files.size, fileCount);
  assert.strictEqual(removedFiles.size, 0);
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

function changeFiles(root: string, relativeFilePaths: Array<string>) {
  const newMtime = new Date('2020-01-01');
  for (const relativeFilePath of relativeFilePaths) {
    fs.utimesSync(path.join(root, relativeFilePath), newMtime, newMtime);
  }
}

async function addCachedCrawlBenchmark(
  suite: Suite,
  root: string,
  cachedFiles: InternalHasteMap['files'],
  changedFiles: Array<string>,
) {
  const isReused = (files: InternalHasteMap['files'], file: string) =>
    files.get(file) === cachedFiles.get(file);

  const crawledFiles = await crawl(root, true, cachedFiles);
  assert.deepStrictEqual(
    new Set(cachedFiles.keys().filter(file => !isReused(crawledFiles, file))),
    new Set(changedFiles),
  );

  const unchangedFile = getModulePath(1);
  suite.add(
    `crawl ${fileCount} files, Node walker, cached, ${changedFiles.length} changed`,
    async () => {
      const files = await crawl(root, true, cachedFiles);
      assert.ok(isReused(files, unchangedFile));
      assert.ok(changedFiles.every(file => !isReused(files, file)));
    },
  );
}

// Build output: as many files as the crawl has to find, in nested directories
// that the ignore pattern rejects.
function addIgnoredTreeBenchmark(suite: Suite, root: string) {
  writeFiles(root);
  for (let i = 0; i < fileCount; i++) {
    writeFile(
      path.join(
        root,
        'build',
        'static',
        `chunk${i % 40}`,
        `part${i % 25}`,
        `file${i}.js`,
      ),
    );
  }

  suite.add(
    `crawl ${fileCount} files, Node walker, ${fileCount} more in an ignored tree`,
    async () => {
      await crawl(root, true);
    },
  );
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

  const changedFiles = Array.from(
    {length: Math.ceil(fileCount / 100)},
    (_, i) => getModulePath(i * 100),
  );
  const filesBeforeChange = await crawl(root, true);
  changeFiles(root, changedFiles);
  const filesAfterChange = await crawl(root, true);
  await addCachedCrawlBenchmark(suite, root, filesAfterChange, []);
  await addCachedCrawlBenchmark(suite, root, filesBeforeChange, changedFiles);
}

function addCacheBenchmarks(suite: Suite, root: string) {
  const hasteMap = makeHasteMapWithoutNames();
  // Dependency names take up much of a real cache.
  let index = 0;
  for (const metadata of hasteMap.files.values()) {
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

type WatchEvent = {filePath: string; stat?: Stats; type: 'add' | 'delete'};

function makeStat(isDirectory: boolean, mtime: number, size: number) {
  return {
    isDirectory: () => isDirectory,
    mtime: new Date(mtime),
    size,
  } as Stats;
}

// Returns the files that the queue processed, and those that it removed.
async function sendEvents(
  hasteMap: InternalHasteMap,
  events: Array<WatchEvent>,
  isFreshInstance: boolean,
) {
  const errors: Array<Error> = [];
  const processedFiles: Array<string> = [];
  const removedFiles: Array<string> = [];
  // The queue copies the haste map before it changes it, so a new queue starts
  // from the same files each time.
  const changeQueue = new ChangeQueue(hasteMap, ['js'], {
    cleanup: () => {},
    emit: () => {},
    hasListeners: () => true,
    ignore: ignoreInWatch,
    ignoreInCrawl,
    mocksPattern: makeOptions().mocksPattern,
    onError: error => {
      errors.push(error);
    },
    platforms: [],
    processFile: (_hasteMap, filePath) => {
      processedFiles.push(filePath);
      return null;
    },
    // The queue calls this for every file that it removes.
    recoverDuplicates: (_hasteMap, relativeFilePath) => {
      removedFiles.push(relativeFilePath);
    },
    rootDir: ROOT,
  });

  for (const {filePath, stat, type} of events) {
    changeQueue.onChange(type, filePath, ROOT, stat, isFreshInstance);
  }
  // The queue is a chain of promises that do no I/O, so it is empty by now.
  await new Promise(resolve => {
    setImmediate(resolve);
  });
  assert.deepStrictEqual(errors, []);

  return {processedFiles, removedFiles};
}

function addWatchmanRestartBenchmark(suite: Suite) {
  const hasteMap = makeHasteMapWithoutNames();
  const events: Array<WatchEvent> = [];
  for (const [filePath, metadata] of hasteMap.files) {
    const stat = makeStat(false, metadata[H.MTIME], metadata[H.SIZE]);
    events.push({filePath, stat, type: 'add'});
  }
  for (let i = 0; i < fileCount; i += 2) {
    const filePath = path.join(
      'node_modules',
      `dep${i % 100}`,
      'lib',
      `file${i}.js`,
    );
    events.push({filePath, stat: makeStat(false, 1000, 42), type: 'add'});
  }
  // Processed last, so it also proves that the queue got through the others.
  const changedFile = getModulePath(0);
  events.push({
    filePath: changedFile,
    stat: makeStat(false, 1, 42),
    type: 'add',
  });

  suite.add(
    `restarted watchman, ${fileCount} tracked files, ${events.length} events`,
    async () => {
      const {processedFiles, removedFiles} = await sendEvents(
        hasteMap,
        events,
        true,
      );
      assert.deepStrictEqual(processedFiles, [path.join(ROOT, changedFile)]);
      // The queue removes a changed file before it adds it again.
      assert.deepStrictEqual(removedFiles, [changedFile]);
    },
  );
}

const FILES_PER_DIRECTORY = 5;

function getFeaturePath(index: number) {
  const feature = Math.floor(index / FILES_PER_DIRECTORY);
  return path.join(
    'packages',
    `pkg${feature % 50}`,
    'src',
    `feature${feature}`,
    `module${index}.js`,
  );
}

// Models a switch between revisions of this repository that are 1000 commits
// apart. `ParcelWatcher` reports a removed or new directory before its files.
function addCheckoutBenchmark(suite: Suite) {
  const removedDirectoryCount = Math.min(
    15,
    Math.floor(fileCount / FILES_PER_DIRECTORY),
  );
  const newDirectoryCount = 200;
  const events: Array<WatchEvent> = [];

  const goneFiles = Array.from(
    {length: removedDirectoryCount * FILES_PER_DIRECTORY},
    (_, i) => getFeaturePath(i),
  );
  for (const [i, filePath] of goneFiles.entries()) {
    if (i % FILES_PER_DIRECTORY === 0) {
      events.push({filePath: path.dirname(filePath), type: 'delete'});
    }
    events.push({filePath, type: 'delete'});
  }

  const firstNewIndex =
    Math.ceil(fileCount / FILES_PER_DIRECTORY) * FILES_PER_DIRECTORY;
  const newFiles = Array.from(
    {length: newDirectoryCount * FILES_PER_DIRECTORY},
    (_, i) => getFeaturePath(firstNewIndex + i),
  );
  const directoryStat = makeStat(true, 1000, 42);
  const fileStat = makeStat(false, 1000, 42);
  const newDirectories = new Set<string>();
  for (const filePath of newFiles) {
    const directory = path.dirname(filePath);
    if (!newDirectories.has(directory)) {
      newDirectories.add(directory);
      events.push({filePath: directory, stat: directoryStat, type: 'add'});
    }
    events.push({filePath, stat: fileStat, type: 'add'});
  }

  const hasteMap = makeHasteMapWithoutNames(getFeaturePath);
  suite.add(
    `checkout, ${fileCount} tracked files, ${removedDirectoryCount} removed and ${newDirectoryCount} new directories`,
    async () => {
      const {processedFiles, removedFiles} = await sendEvents(
        hasteMap,
        events,
        false,
      );
      assert.deepStrictEqual(removedFiles, goneFiles);
      assert.deepStrictEqual(
        processedFiles,
        newFiles.map(filePath => path.join(ROOT, filePath)),
      );
    },
  );
}

function makeModule(functionCount: number) {
  const dependencies = new Set(['node:path', './lazy', './actual']);
  const lines = [
    '/**',
    ' * Copyright (c) Example.',
    ' *',
    ' * This source code is licensed under the MIT license.',
    ' */',
    '',
    "import * as path from 'node:path';",
    "import type {Options} from './types';",
  ];
  for (let i = 0; i < functionCount; i += 5) {
    dependencies.add(`./helpers/helper${i}`);
    lines.push(`import {first${i}, second${i}} from './helpers/helper${i}';`);
  }
  for (let i = 0; i < functionCount; i++) {
    lines.push(
      '',
      '/**',
      ` * Formats entry ${i}, see https://example.com/docs/${i}.`,
      ' *',
      ' * @param options - the options for this entry',
      ' */',
      `export function format${i}(options: Options) {`,
      `  // const unused = require('./commented${i}');`,
      `  const {name = 'entry${i}', values} = options;`,
      '  if (values.length === 0) {',
      '    return null;',
      '  }',
      '',
      '  return values',
      '    .filter(value => value !== undefined) // skip the holes',
      `    .map(value => path.join(name, \`\${value}-${i}\`))`,
      "    .join('\\n');",
      '}',
    );
  }
  lines.push(
    '',
    'export async function load() {',
    "  const lazy = await import('./lazy');",
    "  return lazy.default ?? jest.requireActual('./actual');",
    '}',
    '',
  );
  return {code: lines.join('\n'), dependencies};
}

function addExtractBenchmark(suite: Suite, functionCount: number) {
  const {code, dependencies} = makeModule(functionCount);
  assert.deepStrictEqual(extractor.extract(code), dependencies);

  const size = (code.length / 1000).toFixed(0);
  suite.add(`extract dependencies, ${size} kB`, () => {
    assert.strictEqual(
      new Set(extractor.extract(code)).size,
      dependencies.size,
    );
  });
}

if (!onlyGroup || onlyGroup === 'build') {
  const suite = new Suite({reporter: report});
  suite.add('no removal', createBenchmark(false));
  suite.add('one removal', createBenchmark(true));
  await suite.run();
}

if (!onlyGroup || onlyGroup === 'extract') {
  const suite = new Suite({reporter: createTableReporter('µs')});
  addExtractBenchmark(suite, 5);
  addExtractBenchmark(suite, 300);
  await suite.run();
}

if (onlyGroup !== 'build' && onlyGroup !== 'extract') {
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'jest-haste-map-benchmark-'),
  );

  try {
    const suite = new Suite({reporter: createTableReporter('ms')});
    if (!onlyGroup || onlyGroup === 'crawl') {
      await addCrawlBenchmarks(suite, path.join(temporaryDirectory, 'files'));
      addIgnoredTreeBenchmark(
        suite,
        path.join(temporaryDirectory, 'files-and-build'),
      );
    }
    if (!onlyGroup || onlyGroup === 'cache') {
      addCacheBenchmarks(suite, temporaryDirectory);
    }
    if (!onlyGroup || onlyGroup === 'watch') {
      addWatchmanRestartBenchmark(suite);
      addCheckoutBenchmark(suite);
    }
    await suite.run();
  } finally {
    fs.rmSync(temporaryDirectory, {force: true, recursive: true});
  }
}
