/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {pipeline} from 'node:stream';
import {createGunzip} from 'node:zlib';
import chalk from 'chalk';
import stableStringify from 'fast-json-stable-stringify';
import * as fs from 'graceful-fs';
import type {MergedSummary, RawCoverage} from '@jest/reporters';
import type {Test, TestContext} from '@jest/test-result';
import type {Config} from '@jest/types';
import {invariant, pluralize} from 'jest-util';
import {ValidationError} from 'jest-validate';
import {
  type CoverageSettings,
  SHARD_FILE_EXTENSION,
  SHARD_FORMAT_VERSION,
  type SavedEvent,
  type ShardHeader,
  type ShardPart,
  type ShardRecord,
  getProjectList,
} from './ShardWriter';
import getVersion from './version';

type Shard = {
  coverage: Array<RawCoverage>;
  end?: {bailed: boolean; duration: number};
  events: Array<SavedEvent>;
  filePath: string;
  header: ShardHeader;
  removedSnapshotFiles: Array<{files: Array<string>; project: number}>;
};

export type MergedShards = {
  contexts: Array<TestContext>;
  coverage: Array<RawCoverage>;
  coverageSettings?: CoverageSettings;
  events: Array<SavedEvent>;
  /** The current config, with the settings that the shards decide. */
  globalConfig: Config.GlobalConfig;
  hasResults: boolean;
  removedSnapshotFiles: Map<TestContext, Array<string>>;
  shardCount: number;
  startTime: number;
  summary: MergedSummary;
  testContexts: Set<TestContext>;
  tests: Array<Test>;
};

type RemapPath = (filePath: string) => string;

const createError = (message: string) =>
  new ValidationError('Cannot merge shards', message);

const getShardName = ({header: {shard}}: Shard) =>
  `${shard.shardIndex}/${shard.shardCount}`;

const listNames = (names: Array<string>) =>
  `${names.length === 1 ? 'shard' : 'shards'} ${names.join(', ')}`;

const listShards = (shards: Array<Shard>) =>
  shards.map(shard => `  ${getShardName(shard)}: ${shard.filePath}`).join('\n');

const keepPath: RemapPath = filePath => filePath;

// The directories that differ are above the part that both paths end with, so
// files next to `rootDir` in the same checkout are remapped too.
function createRemapPath(savedRoot: string, currentRoot: string): RemapPath {
  if (savedRoot === currentRoot) {
    return keepPath;
  }

  let from = savedRoot;
  let to = currentRoot;
  while (
    path.basename(from) === path.basename(to) &&
    path.dirname(from) !== path.parse(from).root &&
    path.dirname(to) !== path.parse(to).root
  ) {
    from = path.dirname(from);
    to = path.dirname(to);
  }

  return filePath =>
    filePath === from || filePath.startsWith(from + path.sep)
      ? to + filePath.slice(from.length)
      : filePath;
}

function remapSourceMap<
  T extends {
    file?: string | null;
    sourceRoot?: string | null;
    sources: Array<string | null>;
  },
>(sourceMap: T, remapPath: RemapPath): T {
  const {file, sourceRoot, sources} = sourceMap;

  return {
    ...sourceMap,
    ...(file && {file: remapPath(file)}),
    ...(sourceRoot && {sourceRoot: remapPath(sourceRoot)}),
    sources: sources.map(source => source && remapPath(source)),
  };
}

function remapCoverage(
  coverage: RawCoverage,
  remapPath: RemapPath,
): RawCoverage {
  if (coverage.kind === 'istanbul') {
    const {data} = coverage;
    const {inputSourceMap} = data as {
      inputSourceMap?: Parameters<typeof remapSourceMap>[0];
    };

    return {
      data: {
        ...data,
        path: remapPath(data.path),
        ...(inputSourceMap && {
          inputSourceMap: remapSourceMap(inputSourceMap, remapPath),
        }),
      },
      kind: 'istanbul',
    };
  }

  const {transform, url} = coverage;

  return {
    ...coverage,
    transform: transform && {
      ...transform,
      sourceMap:
        transform.sourceMap && remapSourceMap(transform.sourceMap, remapPath),
    },
    url: remapPath(url),
  };
}

function remapEvent(event: SavedEvent, remapPath: RemapPath): SavedEvent {
  const test = {...event.test, path: remapPath(event.test.path)};

  return event.type === 'test-file-result'
    ? {
        ...event,
        result: {
          ...event.result,
          testFilePath: remapPath(event.result.testFilePath),
        },
        test,
      }
    : {...event, test};
}

const remapHeader = (
  header: ShardHeader,
  remapPath: RemapPath,
): ShardHeader => ({
  ...header,
  coverageSettings: header.coverageSettings && {
    ...header.coverageSettings,
    changedFiles: header.coverageSettings.changedFiles?.map(remapPath),
    collectCoverageFrom:
      header.coverageSettings.collectCoverageFrom.map(remapPath),
    sourcesRelatedToTestsInChangedFiles:
      header.coverageSettings.sourcesRelatedToTestsInChangedFiles?.map(
        remapPath,
      ),
  },
  tests: header.tests.map(test => ({...test, path: remapPath(test.path)})),
});

function parseRecord(line: string, filePath: string): ShardRecord {
  try {
    return JSON.parse(line);
  } catch {
    throw createError(`${filePath} is damaged.`);
  }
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
  } catch {
    throw createError(`${filePath} is damaged.`);
  }

  if (rest) {
    yield rest;
  }
}

async function readShard(filePath: string, rootDir: string): Promise<Shard> {
  let shard: Shard | undefined;
  let remapPath = keepPath;

  for await (const line of readLines(filePath)) {
    const record = parseRecord(line, filePath);

    if (!shard) {
      checkHeader(record, filePath);
      remapPath = createRemapPath(record.rootDir, rootDir);
      shard = {
        coverage: [],
        events: [],
        filePath,
        header: remapHeader(record, remapPath),
        removedSnapshotFiles: [],
      };
      continue;
    }

    switch (record.type) {
      case 'header':
        throw createError(`${filePath} is damaged.`);
      case 'coverage':
        shard.coverage.push(remapCoverage(record.coverage, remapPath));
        break;
      case 'removed-snapshot-files':
        shard.removedSnapshotFiles.push({
          files: record.files.map(remapPath),
          project: record.project,
        });
        break;
      case 'end':
        shard.end = record;
        break;
      default:
        shard.events.push(remapEvent(record, remapPath));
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

function isPartSaved(shards: Array<Shard>, part: ShardPart): boolean {
  const without = shards.filter(({header}) => !header.parts.includes(part));

  if (without.length > 0 && without.length < shards.length) {
    throw createError(
      `${part === 'coverage' ? 'Coverage is' : 'Test results are'} missing from ${listNames(without.map(getShardName))}, but not from the other shards.`,
    );
  }

  return without.length === 0;
}

function checkCoverageSettings(shards: Array<Shard>) {
  const [first, ...others] = shards;

  for (const setting of [
    'coverageProvider',
    'collectCoverageFrom',
    'changedFiles',
    'sourcesRelatedToTestsInChangedFiles',
  ] as const) {
    const getValue = ({header}: Shard) =>
      stableStringify(header.coverageSettings?.[setting] ?? null);
    const mismatch = others.find(shard => getValue(shard) !== getValue(first));

    if (mismatch) {
      throw createError(
        `Shards ${getShardName(first)} and ${getShardName(mismatch)} collected coverage with a different \`${setting}\`.`,
      );
    }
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
  const {rootDir, shardDirectory} = globalConfig;
  invariant(shardDirectory);

  const fileNames = fs.existsSync(shardDirectory)
    ? fs
        .readdirSync(shardDirectory)
        .filter(name => name.endsWith(SHARD_FILE_EXTENSION))
    : [];
  if (fileNames.length === 0) {
    throw createError(
      `No shards found in ${shardDirectory}. Run every shard with \`--saveShard\` first.`,
    );
  }

  const shards = await Promise.all(
    fileNames.map(name => readShard(path.join(shardDirectory, name), rootDir)),
  );
  shards.sort((a, b) => a.header.shard.shardIndex - b.header.shard.shardIndex);

  checkShardNumbers(shards, shardDirectory);
  checkProjects(shards, globalConfig, contexts);
  const hasCoverage = isPartSaved(shards, 'coverage');
  const hasResults = isPartSaved(shards, 'results');
  if (hasCoverage) {
    checkCoverageSettings(shards);
  }

  const bailed = shards.filter(({end}) => end!.bailed);
  if (!hasResults && bailed.length > 0) {
    throw createError(
      `The coverage of ${listNames(bailed.map(getShardName))} is incomplete, because \`--bail\` stopped the run.`,
    );
  }

  const {coverageSettings, seed, updateSnapshot} = shards[0].header;

  return {
    contexts,
    coverage: shards.flatMap(({coverage}) => coverage),
    coverageSettings,
    events: shards.flatMap(({events}) => events),
    globalConfig: Object.freeze({
      ...globalConfig,
      ...(coverageSettings && {
        collectCoverageFrom: coverageSettings.collectCoverageFrom,
        coverageProvider: coverageSettings.coverageProvider,
      }),
      collectCoverage: hasCoverage,
      seed,
      showSeed: shards.some(({header}) => header.showSeed),
      updateSnapshot: shards.every(
        ({header}) => header.updateSnapshot === updateSnapshot,
      )
        ? updateSnapshot
        : 'none',
    }),
    hasResults,
    removedSnapshotFiles: mergeRemovedSnapshotFiles(shards, contexts),
    shardCount: shards.length,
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
  const message = `Merged ${parts.join(' and ')} from ${pluralize('shard', shardCount)}`;

  return globalConfig.coverageThreshold && !globalConfig.collectCoverage
    ? `${message}\n${chalk.yellow('`coverageThreshold` was not checked, because the shards contain no coverage.')}`
    : message;
}
