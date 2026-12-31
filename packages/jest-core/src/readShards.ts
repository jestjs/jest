/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {pipeline} from 'node:stream';
import {createGunzip} from 'node:zlib';
import stableStringify from 'fast-json-stable-stringify';
import * as fs from 'graceful-fs';
import {TestPathPatterns} from '@jest/pattern';
import type {MergedSummary, RawCoverage} from '@jest/reporters';
import type {Test, TestContext} from '@jest/test-result';
import type {Config} from '@jest/types';
import {replaceRootDirInPath} from 'jest-config';
import {globsToMatcher, invariant, pluralize} from 'jest-util';
import {ValidationError} from 'jest-validate';
import type {ReplayEvent} from './ReplayRunner';
import {
  type EndRecord,
  type ProjectCoverageSettings,
  SHARD_FILE_EXTENSION,
  SHARD_FORMAT_VERSION,
  type SavedEvent,
  type ShardHeader,
  type ShardPart,
  type ShardRecord,
  getProjectCoverageSettings,
  getProjectList,
  hashTestList,
} from './ShardWriter';
import {
  type PathRemapper,
  createPathRemapper,
  isWindowsPath,
} from './createPathRemapper';
import remapCompiledCode from './remapCompiledCode';
import {type CoverageLayout, TestCoverageReader} from './testCoverage';
import getVersion from './version';

const SPLIT_HINT =
  'The tests have to be split in the same way on every machine. With a custom `testSequencer`, check its `shard` method.';

// They do not use the coverage of single test files.
const BUILT_IN_REPORTERS = new Set([
  'agent',
  'default',
  'github-actions',
  'summary',
]);

type Shard = {
  coverage: Array<RawCoverage>;
  end?: EndRecord;
  events: Array<ReplayEvent>;
  filePath: string;
  header: ShardHeader;
  removedSnapshotFiles: Array<{files: Array<string>; project: number}>;
};

export type MergedShards = {
  changedFiles?: Set<string>;
  contexts: Array<TestContext>;
  coverage: Array<RawCoverage>;
  events: Array<ReplayEvent>;
  /** The current config, with the settings that the shards decide. */
  globalConfig: Config.GlobalConfig;
  hasResults: boolean;
  openHandles: Array<Error>;
  removedSnapshotFiles: Map<TestContext, Array<string>>;
  shardCount: number;
  sourcesRelatedToTestsInChangedFiles?: Set<string>;
  startTime: number;
  summary: MergedSummary;
  testContexts: Set<TestContext>;
  tests: Array<Test>;
};

const createError = (message: string) =>
  new ValidationError('Cannot merge shards', message);

const getShardName = ({header: {shard}}: Shard) =>
  `${shard.shardIndex}/${shard.shardCount}`;

const listNames = (names: Array<string>) =>
  `${names.length === 1 ? 'shard' : 'shards'} ${names.join(', ')}`;

const listShards = (shards: Array<Shard>) =>
  shards.map(shard => `  ${getShardName(shard)}: ${shard.filePath}`).join('\n');

function remapSourceMap<
  T extends {
    file?: string | null;
    sourceRoot?: string | null;
    sources: Array<string | null>;
  },
>(sourceMap: T, {remapPath}: PathRemapper): T {
  const {file, sourceRoot, sources} = sourceMap;

  return {
    ...sourceMap,
    ...(file && {file: remapPath(file)}),
    ...(sourceRoot && {sourceRoot: remapPath(sourceRoot)}),
    sources: sources.map(source => source && remapPath(source)),
  };
}

function remapLayout<T extends CoverageLayout>(
  layout: T,
  remapper: PathRemapper,
): T {
  const {inputSourceMap} = layout as {
    inputSourceMap?: Parameters<typeof remapSourceMap>[0];
  };

  return {
    ...layout,
    path: remapper.remapPath(layout.path),
    ...(inputSourceMap && {
      inputSourceMap: remapSourceMap(inputSourceMap, remapper),
    }),
  };
}

function remapCoverage(
  coverage: RawCoverage,
  remapper: PathRemapper,
): RawCoverage {
  const {remapPath} = remapper;
  if (coverage.kind === 'istanbul') {
    return {data: remapLayout(coverage.data, remapper), kind: 'istanbul'};
  }

  if (coverage.kind === 'unreadable') {
    return {...coverage, url: remapPath(coverage.url)};
  }

  const remapped = remapCompiledCode(coverage, remapper);
  const {transform, url} = remapped;

  return {
    ...remapped,
    transform: transform && {
      ...transform,
      sourceMap:
        transform.sourceMap && remapSourceMap(transform.sourceMap, remapper),
    },
    url: remapPath(url),
  };
}

function remapEvent(
  event: SavedEvent,
  {remapPath, remapStack}: PathRemapper,
  isSilent: boolean,
): SavedEvent {
  const test = {...event.test, path: remapPath(event.test.path)};

  return event.type === 'test-file-result'
    ? {
        ...event,
        result: {
          ...event.result,
          console: isSilent
            ? undefined
            : event.result.console?.map(entry => ({
                ...entry,
                origin: remapStack(entry.origin),
              })),
          testFilePath: remapPath(event.result.testFilePath),
        },
        test,
      }
    : {...event, test};
}

const remapHeader = (
  header: ShardHeader,
  {remapPath}: PathRemapper,
): ShardHeader => ({
  ...header,
  changedFiles: header.changedFiles?.map(remapPath),
  coverageDirectory: remapPath(header.coverageDirectory),
  coverageSettings: header.coverageSettings && {
    ...header.coverageSettings,
    collectCoverageFrom:
      header.coverageSettings.collectCoverageFrom.map(remapPath),
    coverageThreshold:
      header.coverageSettings.coverageThreshold &&
      (Object.fromEntries(
        Object.entries(header.coverageSettings.coverageThreshold).map(
          ([group, threshold]) => [remapPath(group), threshold],
        ),
      ) as Config.GlobalConfig['coverageThreshold']),
  },
  sourcesRelatedToTestsInChangedFiles:
    header.sourcesRelatedToTestsInChangedFiles?.map(remapPath),
  testSelection: {
    ...header.testSelection,
    nonFlagArgs: header.testSelection.nonFlagArgs.map(remapPath),
    testPathPatterns: header.testSelection.testPathPatterns.map(remapPath),
  },
  tests: header.tests.map(test => ({...test, path: remapPath(test.path)})),
});

function parseRecord(line: string, filePath: string): ShardRecord {
  let record: ShardRecord | null = null;
  try {
    record = JSON.parse(line);
  } catch {
    // The check below throws the error.
  }

  if (record === null) {
    throw createError(`${filePath} is damaged.`);
  }
  return record;
}

function checkHeader(
  header: ShardRecord,
  filePath: string,
): asserts header is ShardHeader {
  if (header.type !== 'header') {
    throw createError(`${filePath} is not a file saved by \`--saveShard\`.`);
  }

  const {formatVersion, jestVersion} = header;
  if (formatVersion !== SHARD_FORMAT_VERSION || jestVersion !== getVersion()) {
    throw createError(
      `${filePath} was saved by Jest ${jestVersion} in format ${formatVersion}, but this is Jest ${getVersion()} with format ${SHARD_FORMAT_VERSION}.`,
    );
  }
}

async function* readLines(filePath: string): AsyncGenerator<string> {
  const content = createGunzip().setEncoding('utf8');
  pipeline(fs.createReadStream(filePath), content, () => {
    // The loop below throws the error.
  });
  let rest = '';

  try {
    for await (const chunk of content) {
      const lines = chunk.split('\n');
      lines[0] = rest + lines[0];
      rest = lines.pop()!;
      yield* lines;
    }
  } catch (error) {
    const {code, message} = error as NodeJS.ErrnoException;
    throw createError(
      code?.startsWith('Z_')
        ? `${filePath} is damaged.`
        : `${filePath} could not be read: ${message}`,
    );
  }

  if (rest) {
    yield rest;
  }
}

async function readShard(
  filePath: string,
  {reporters, rootDir, silent}: Config.GlobalConfig,
  contexts: Array<TestContext>,
): Promise<Shard> {
  let shard: Shard | undefined;
  let remapper: PathRemapper | undefined;
  const testCoverage = new TestCoverageReader();
  const hasCustomReporter = reporters?.some(
    ([reporter]) => !BUILT_IN_REPORTERS.has(reporter),
  );
  const isSilent = ({test}: SavedEvent) =>
    contexts[test.project]?.config.silent ?? silent ?? false;

  for await (const line of readLines(filePath)) {
    const record = parseRecord(line, filePath);

    if (!shard || !remapper) {
      checkHeader(record, filePath);
      if (isWindowsPath(record.rootDir) !== isWindowsPath(rootDir)) {
        throw createError(
          `${filePath} was saved in ${record.rootDir}, but this run is in ${rootDir}. ` +
            'Shards from Windows can only be merged on Windows, and shards from other systems only on those.',
        );
      }
      remapper = createPathRemapper(record.rootDir, rootDir);
      shard = {
        coverage: [],
        events: [],
        filePath,
        header: remapHeader(record, remapper),
        removedSnapshotFiles: [],
      };
      continue;
    }

    switch (record.type) {
      case 'header':
        throw createError(`${filePath} is damaged.`);
      case 'coverage': {
        const coverage = remapCoverage(record.coverage, remapper);
        shard.coverage.push(coverage);
        if (coverage.kind === 'v8') {
          testCoverage.addScript(coverage);
        }
        break;
      }
      case 'istanbul-layout':
        testCoverage.addLayout(remapLayout(record.layout, remapper));
        break;
      case 'istanbul-hits':
        // TODO: Known issue: high memory use. With a custom reporter, the hit
        // counts of all test files stay in memory until the merge ends, even if
        // the reporter never reads `coverage`. That can be more than 1 GB for
        // thousands of test files. Keeping them in a temporary file, and reading
        // them back in `readTestCoverage`, would avoid it.
        if (hasCustomReporter) {
          testCoverage.addHits(record.hits);
        }
        break;
      case 'istanbul-coverage':
        shard.coverage.push(testCoverage.readTotal(record.layout, record.hits));
        break;
      case 'removed-snapshot-files':
        shard.removedSnapshotFiles.push({
          files: record.files.map(remapper.remapPath),
          project: record.project,
        });
        break;
      case 'end':
        shard.end = {
          ...record,
          openHandles: record.openHandles.map(({stack, ...error}) => ({
            ...error,
            stack: stack && remapper!.remapStack(stack),
          })),
        };
        break;
      case 'test-file-result': {
        const {coverage, ...event} = record;
        shard.events.push({
          ...remapEvent(event, remapper, isSilent(event)),
          // Rebuilt when it is needed, because it can be large
          readCoverage:
            hasCustomReporter && coverage
              ? () => testCoverage.readTestCoverage(coverage)
              : undefined,
        });
        break;
      }
      default:
        shard.events.push(remapEvent(record, remapper, isSilent(record)));
    }
  }

  if (!shard?.end) {
    throw createError(`${filePath} is incomplete.`);
  }

  return shard;
}

function checkShardNumbers(shards: Array<Shard>, directory: string) {
  const {shardCount} = shards[0].header.shard;

  if (shards.some(({header}) => header.shard.shardCount !== shardCount)) {
    throw createError(
      `The shards are from runs with different shard counts:\n${listShards(shards)}`,
    );
  }

  const duplicates = shards.filter(shard =>
    shards.some(
      other => other !== shard && getShardName(other) === getShardName(shard),
    ),
  );
  if (duplicates.length > 0) {
    throw createError(
      `The same shard was found more than once:\n${listShards(duplicates)}`,
    );
  }

  const savedIndexes = new Set(
    shards.map(({header}) => header.shard.shardIndex),
  );
  const missing = Array.from(
    {length: shardCount},
    (_, index) => index + 1,
  ).filter(index => !savedIndexes.has(index));
  if (missing.length > 0) {
    throw createError(
      `Missing ${listNames(missing.map(index => `${index}/${shardCount}`))} in ${directory}.\n` +
        'A shard that crashed, or found no tests without `--passWithNoTests`, is not saved.',
    );
  }
}

function checkProjects(
  shards: Array<Shard>,
  globalConfig: Config.GlobalConfig,
  contexts: Array<TestContext>,
) {
  const projects = JSON.stringify(
    getProjectList(globalConfig.rootDir, contexts),
  );
  const mismatches = shards.filter(
    ({header}) => JSON.stringify(header.projects) !== projects,
  );

  if (mismatches.length > 0) {
    throw createError(
      `The projects of ${listNames(mismatches.map(getShardName))} differ from the projects of this run. ` +
        'Use the same config, `--projects`, `--selectProjects` and `--ignoreProjects` as the shards.',
    );
  }
}

function checkProjectCoverageSettings(
  shards: Array<Shard>,
  {rootDir}: Config.GlobalConfig,
  contexts: Array<TestContext>,
) {
  const currentSettings = getProjectCoverageSettings(rootDir, contexts);

  for (const shard of shards) {
    const {projectCoverageSettings, projects} = shard.header;
    const {isSamePattern} = createPathRemapper(shard.header.rootDir, rootDir);

    for (const [index, saved] of projectCoverageSettings!.entries()) {
      const current = currentSettings[index];
      const mismatch = (
        Object.keys(current) as Array<keyof ProjectCoverageSettings>
      ).find(
        setting =>
          saved[setting].length !== current[setting].length ||
          saved[setting].some(
            (pattern, patternIndex) =>
              !isSamePattern(pattern, current[setting][patternIndex]),
          ),
      );

      if (mismatch) {
        const {displayName, rootDir: projectDirectory} = projects[index];
        const project =
          projects.length > 1
            ? ` for project ${displayName ?? projectDirectory}`
            : '';
        throw createError(
          `Shard ${getShardName(shard)} ran with a different \`${mismatch}\`${project} than this run, so other files would count for coverage. ` +
            'Use the same config and flags as the shards.',
        );
      }
    }
  }
}

function checkTestLists([first, ...others]: Array<Shard>) {
  const mismatch = others.find(
    ({header}) => header.testListHash !== first.header.testListHash,
  );

  if (mismatch) {
    throw createError(
      `Shards ${getShardName(first)} and ${getShardName(mismatch)} were split from different lists of tests, so some tests can be missing. ` +
        'Run every shard on the same commit, with the same config and the same selection of tests.',
    );
  }
}

// A custom sequencer can split the same list differently on every machine.
function checkShardTests(shards: Array<Shard>) {
  const allTests = shards.flatMap(({header}) => header.shardTests);
  // A test can be in the list twice, for example with `--runTestsByPath`
  if (hashTestList(allTests) === shards[0].header.testListHash) {
    return;
  }

  const shardsByTest = new Map<string, Shard>();

  for (const shard of shards) {
    for (const test of shard.header.shardTests) {
      const key = JSON.stringify(test);
      const other = shardsByTest.get(key);
      if (other) {
        throw createError(
          `${test[1]} is in shards ${getShardName(other)} and ${getShardName(shard)}. ${SPLIT_HINT}`,
        );
      }
      shardsByTest.set(key, shard);
    }
  }

  throw createError(`Some tests are in none of the shards. ${SPLIT_HINT}`);
}

function isPartSaved(shards: Array<Shard>, part: ShardPart): boolean {
  const without = shards.filter(({header}) => !header.parts.includes(part));

  if (without.length > 0 && without.length < shards.length) {
    throw createError(
      `${part === 'coverage' ? 'Coverage is' : 'Test results are'} missing from ${listNames(without.map(getShardName))}, but not from the other shards.`,
    );
  }

  return without.length === 0;
}

function mergeFileLists(
  shards: Array<Shard>,
  key: 'changedFiles' | 'sourcesRelatedToTestsInChangedFiles',
): Set<string> | undefined {
  const lists = shards.map(({header}) => header[key]).filter(Boolean);

  return lists.length > 0 ? new Set(lists.flatMap(list => list!)) : undefined;
}

// These filters apply after the split, so the lists of tests are the same.
function checkTestSelection([first, ...others]: Array<Shard>) {
  for (const setting of ['onlyFailures', 'testNamePattern'] as const) {
    const mismatch = others.find(
      ({header}) =>
        header.testSelection[setting] !== first.header.testSelection[setting],
    );

    if (mismatch) {
      throw createError(
        `Shards ${getShardName(first)} and ${getShardName(mismatch)} ran with a different \`${setting}\`, so some tests can be missing. ` +
          'Run every shard with the same selection of tests.',
      );
    }
  }
}

// `--findRelatedTests` appends those of its files that the globs already match,
// so they select nothing else.
function selectsSameFiles(
  {coverageSettings, testSelection}: ShardHeader,
  current: Array<string>,
  rootDir: string,
) {
  const saved = coverageSettings!.collectCoverageFrom;
  const relatedFiles = testSelection.findRelatedTests
    ? testSelection.nonFlagArgs.map(argument => {
        const filePath = replaceRootDirInPath(rootDir, argument);
        return path.isAbsolute(filePath)
          ? path.relative(rootDir, filePath)
          : filePath;
      })
    : [];

  return (
    current.every((glob, index) => glob === saved[index]) &&
    saved.slice(current.length).every(added => relatedFiles.includes(added))
  );
}

function checkCoverageSettings(
  shards: Array<Shard>,
  {collectCoverageFrom, coverageThreshold, rootDir}: Config.GlobalConfig,
  contexts: Array<TestContext>,
) {
  const [first, ...others] = shards;
  const coverageDirectories = shards.map(
    ({header}) => header.coverageDirectory + path.sep,
  );
  // Shards in the same checkout see the output of earlier ones as changes, such
  // as snapshots, reports and saved shards.
  const canHaveCoverage = (filePath: string) =>
    coverageDirectories.every(directory => !filePath.startsWith(directory)) &&
    contexts.some(
      ({config: {forceCoverageMatch, moduleFileExtensions}}) =>
        globsToMatcher(forceCoverageMatch)(filePath) ||
        moduleFileExtensions.some(
          extension =>
            extension !== 'json' && filePath.endsWith(`.${extension}`),
        ),
    );

  for (const setting of [
    'coverageProvider',
    'collectCoverageFrom',
    'changedFiles',
    'sourcesRelatedToTestsInChangedFiles',
    ...(coverageThreshold ? [] : (['coverageThreshold'] as const)),
  ] as const) {
    const getValue = ({header}: Shard) =>
      stableStringify(
        {
          ...header,
          ...header.coverageSettings,
          changedFiles: header.changedFiles?.filter(canHaveCoverage),
        }[setting] ?? null,
      );
    const mismatch = others.find(shard => getValue(shard) !== getValue(first));

    if (mismatch) {
      throw createError(
        `Shards ${getShardName(first)} and ${getShardName(mismatch)} ran with a different \`${setting}\`.`,
      );
    }
  }

  if (
    collectCoverageFrom.length > 0 &&
    !selectsSameFiles(first.header, collectCoverageFrom, rootDir)
  ) {
    throw createError(
      'The shards ran with a different `collectCoverageFrom` than this run. ' +
        'Use the same config and flags as the shards.',
    );
  }
}

function describeSeeds(shards: Array<Shard>): number | string {
  const seeds = new Set(shards.map(({header}) => header.seed));

  return seeds.size === 1
    ? shards[0].header.seed
    : shards
        .map(shard => `${shard.header.seed} (shard ${getShardName(shard)})`)
        .join(', ');
}

function mergeRemovedSnapshotFiles(
  shards: Array<Shard>,
  contexts: Array<TestContext>,
) {
  const filesByContext = new Map<TestContext, Array<string>>();

  const savedFiles = shards.flatMap(shard => shard.removedSnapshotFiles);

  // Every shard looks for obsolete files in the whole project.
  for (const {files, project} of savedFiles) {
    const context = contexts[project];
    filesByContext.set(context, [
      ...new Set([...(filesByContext.get(context) ?? []), ...files]),
    ]);
  }

  return filesByContext;
}

export default async function readShards(
  globalConfig: Config.GlobalConfig,
  contexts: Array<TestContext>,
): Promise<MergedShards> {
  const {collectCoverage, coverageThreshold, shardDirectory} = globalConfig;
  invariant(shardDirectory);

  const fileNames = fs.existsSync(shardDirectory)
    ? fs
        .readdirSync(shardDirectory, {encoding: 'utf8', recursive: true})
        .filter(
          name =>
            name.endsWith(SHARD_FILE_EXTENSION) &&
            // A downloaded artifact can be a directory with the name of its file
            !fs
              .statSync(path.join(shardDirectory, name), {
                throwIfNoEntry: false,
              })
              ?.isDirectory(),
        )
        .sort()
    : [];
  if (fileNames.length === 0) {
    throw createError(
      `No shards found in ${shardDirectory}. Run every shard with \`--saveShard\` first.`,
    );
  }

  const shards = await Promise.all(
    fileNames.map(name =>
      readShard(path.join(shardDirectory, name), globalConfig, contexts),
    ),
  );
  shards.sort((a, b) => a.header.shard.shardIndex - b.header.shard.shardIndex);

  checkShardNumbers(shards, shardDirectory);
  checkProjects(shards, globalConfig, contexts);
  checkTestLists(shards);
  checkShardTests(shards);
  checkTestSelection(shards);
  const hasCoverage = isPartSaved(shards, 'coverage');
  const hasResults = isPartSaved(shards, 'results');
  if (hasCoverage) {
    checkCoverageSettings(shards, globalConfig, contexts);
    checkProjectCoverageSettings(shards, globalConfig, contexts);
  } else if (collectCoverage && coverageThreshold) {
    throw createError(
      '`coverageThreshold` cannot be checked, because the shards contain no coverage.\n' +
        'Run every shard with `--coverage --saveShard`, or merge only the test results with `--coverage=false`.',
    );
  }

  const bailed = shards.filter(({end}) => end!.bailed);
  if (!hasResults && bailed.length > 0) {
    throw createError(
      `The coverage of ${listNames(bailed.map(getShardName))} is incomplete, because \`--bail\` stopped the run.`,
    );
  }

  const {coverageSettings, seed, testSelection, updateSnapshot} =
    shards[0].header;

  return {
    changedFiles: mergeFileLists(shards, 'changedFiles'),
    contexts,
    coverage: shards.flatMap(({coverage}) => coverage),
    events: shards.flatMap(({events}) => events),
    globalConfig: Object.freeze({
      ...globalConfig,
      ...coverageSettings,
      ...testSelection,
      // JSON drops `undefined`, but a filter of only the merge has no effect
      changedSince: testSelection.changedSince,
      collectCoverage: hasCoverage,
      coverageThreshold:
        coverageThreshold ?? coverageSettings?.coverageThreshold,
      seed,
      showSeed: shards.some(({header}) => header.showSeed),
      testNamePattern: testSelection.testNamePattern,
      testPathPatterns: new TestPathPatterns(testSelection.testPathPatterns),
      updateSnapshot: shards.every(
        ({header}) => header.updateSnapshot === updateSnapshot,
      )
        ? updateSnapshot
        : 'none',
    }),
    hasResults,
    openHandles: shards.flatMap(({end}) =>
      end!.openHandles.map(error =>
        Object.assign(new Error(error.message), error),
      ),
    ),
    removedSnapshotFiles: mergeRemovedSnapshotFiles(shards, contexts),
    shardCount: shards.length,
    sourcesRelatedToTestsInChangedFiles: mergeFileLists(
      shards,
      'sourcesRelatedToTestsInChangedFiles',
    ),
    startTime: Math.min(...shards.map(({header}) => header.startTime)),
    summary: {
      runTime: Math.max(...shards.map(({end}) => end!.duration)) / 1000,
      seed: describeSeeds(shards),
    },
    testContexts: new Set(
      contexts.filter((_, index) =>
        shards.some(({header}) => header.projectsWithTests.includes(index)),
      ),
    ),
    tests: shards.flatMap(({header}) =>
      header.tests.map(({duration, path, project}) => ({
        context: contexts[project],
        duration,
        path,
      })),
    ),
  };
}

export function describeMergedShards({
  globalConfig,
  hasResults,
  shardCount,
}: MergedShards): string {
  const parts = [
    ...(hasResults ? ['test results'] : []),
    ...(globalConfig.collectCoverage ? ['coverage'] : []),
  ];

  return `Merged ${parts.join(' and ')} from ${pluralize('shard', shardCount)}`;
}
