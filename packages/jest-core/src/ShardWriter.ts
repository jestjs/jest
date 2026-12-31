/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createHash} from 'node:crypto';
import * as path from 'node:path';
import {pipeline} from 'node:stream/promises';
import {createGzip} from 'node:zlib';
import * as fs from 'graceful-fs';
import type {
  CoverageReporter,
  RawCoverage,
  Reporter,
  ReporterContext,
} from '@jest/reporters';
import {
  type AssertionResult,
  type PackedValue,
  type SerializableError,
  type Test,
  type TestCaseResult,
  type TestContext,
  type TestResult,
  packValue,
} from '@jest/test-result';
import type {Circus, Config} from '@jest/types';
import {invariant, isError} from 'jest-util';
import {ValidationError} from 'jest-validate';
import {
  IstanbulCoverageWriter,
  type IstanbulRecord,
  type SavedTestCoverage,
} from './testCoverage';
import getVersion from './version';

export const SHARD_FORMAT_VERSION = 1;
export const SHARD_FILE_EXTENSION = '.jsonl.gz';

export type ShardPart = 'coverage' | 'results';

/** `project` is an index into `projects` of the header. */
export type SavedTest = {duration?: number; path: string; project: number};

/** The path is relative to `rootDir`, so it is the same in every checkout. */
export type ListedTest = [project: number, path: string];

export type PackedAssertionResult<T extends AssertionResult> = Omit<
  T,
  'failureDetails'
> & {failureDetails?: PackedValue};

export type SavedTestResult = Omit<
  TestResult,
  'testExecError' | 'testResults'
> & {
  testExecError?: PackedValue;
  testResults: Array<PackedAssertionResult<AssertionResult>>;
};

export type CoverageSettings = Pick<
  Config.GlobalConfig,
  'collectCoverageFrom' | 'coverageProvider' | 'coverageThreshold'
>;

/** Filters that the summary and custom reporters can show. */
export type TestSelection = Pick<
  Config.GlobalConfig,
  | 'changedSince'
  | 'findRelatedTests'
  | 'lastCommit'
  | 'nonFlagArgs'
  | 'onlyChanged'
  | 'onlyFailures'
  | 'runTestsByPath'
  | 'testNamePattern'
> & {testPathPatterns: Array<string>};

/** The settings of a project that decide which files count for coverage. */
export type ProjectCoverageSettings = Record<
  | 'coveragePathIgnorePatterns'
  | 'forceCoverageMatch'
  | 'globalSetup'
  | 'globalTeardown'
  | 'setupFiles'
  | 'setupFilesAfterEnv'
  | 'testMatch'
  | 'testPathIgnorePatterns'
  | 'testRegex',
  Array<string>
>;

export type ShardHeader = {
  changedFiles?: Array<string>;
  coverageDirectory: string;
  coverageSettings?: CoverageSettings;
  formatVersion: number;
  jestVersion: string;
  parts: Array<ShardPart>;
  projectCoverageSettings?: Array<ProjectCoverageSettings>;
  projects: Array<{displayName?: string; rootDir: string}>;
  projectsWithTests: Array<number>;
  rootDir: string;
  seed: number;
  shard: NonNullable<Config.GlobalConfig['shard']>;
  showSeed: boolean;
  sourcesRelatedToTestsInChangedFiles?: Array<string>;
  startTime: number;
  /** The tests of this shard, before `--onlyFailures` filters them. */
  shardTests: Array<ListedTest>;
  /** Of all tests, before they were split into shards. */
  testListHash: string;
  testSelection: TestSelection;
  tests: Array<SavedTest>;
  type: 'header';
  updateSnapshot: Config.GlobalConfig['updateSnapshot'];
};

export type SavedEvent =
  | {test: SavedTest; type: 'test-file-start'}
  | {
      info: Circus.TestCaseStartInfo;
      test: SavedTest;
      type: 'test-case-start';
    }
  | {
      result: PackedAssertionResult<TestCaseResult>;
      test: SavedTest;
      type: 'test-case-result';
    }
  | {
      coverage?: SavedTestCoverage;
      result: SavedTestResult;
      test: SavedTest;
      type: 'test-file-result';
    };

type RunSummary = {bailed: boolean; duration: number};

export type EndRecord = RunSummary & {
  openHandles: Array<Pick<Error, 'message' | 'name' | 'stack'>>;
  type: 'end';
};

export type ShardRecord =
  | ShardHeader
  | SavedEvent
  | EndRecord
  | IstanbulRecord
  | {files: Array<string>; project: number; type: 'removed-snapshot-files'}
  | {coverage: RawCoverage; type: 'coverage'};

export const getProjectList = (
  rootDir: string,
  contexts: Array<TestContext>,
): ShardHeader['projects'] =>
  contexts.map(({config}) => ({
    displayName: config.displayName?.name,
    rootDir: path.relative(rootDir, config.rootDir),
  }));

const getTestSelection = ({
  changedSince,
  findRelatedTests,
  lastCommit,
  nonFlagArgs,
  onlyChanged,
  onlyFailures,
  runTestsByPath,
  testNamePattern,
  testPathPatterns,
}: Config.GlobalConfig): TestSelection => ({
  changedSince,
  findRelatedTests,
  lastCommit,
  nonFlagArgs,
  onlyChanged,
  onlyFailures,
  runTestsByPath,
  testNamePattern,
  testPathPatterns: testPathPatterns.patterns,
});

export const hashTestList = (tests: Array<ListedTest>): string =>
  createHash('sha256')
    .update(
      tests
        .map(test => JSON.stringify(test))
        .sort()
        .join('\n'),
    )
    .digest('hex');

export function getProjectCoverageSettings(
  rootDir: string,
  contexts: Array<TestContext>,
): Array<ProjectCoverageSettings> {
  // Files outside `rootDir`, such as those in a global package cache, can be in
  // another place on every machine.
  const getProjectFiles = (files: Array<string | undefined>) =>
    files
      .filter(filePath => filePath?.startsWith(rootDir + path.sep))
      .map(filePath => path.relative(rootDir, filePath!));

  return contexts.map(({config}) => ({
    coveragePathIgnorePatterns: config.coveragePathIgnorePatterns,
    forceCoverageMatch: config.forceCoverageMatch,
    globalSetup: getProjectFiles([config.globalSetup]),
    globalTeardown: getProjectFiles([config.globalTeardown]),
    setupFiles: getProjectFiles(config.setupFiles),
    setupFilesAfterEnv: getProjectFiles(config.setupFilesAfterEnv),
    testMatch: config.testMatch,
    testPathIgnorePatterns: config.testPathIgnorePatterns,
    testRegex: config.testRegex.map(String),
  }));
}

// Custom runners can leave `failureDetails` out.
const packAssertionResult = <T extends AssertionResult>(
  result: T,
): PackedAssertionResult<T> => ({
  ...result,
  failureDetails: result.failureDetails && packValue(result.failureDetails),
});

const packTestExecError = (error?: SerializableError) =>
  error && packValue(error);

export default class ShardWriter implements Reporter {
  private readonly _contexts: Array<TestContext>;
  private readonly _compressedPath: string;
  private readonly _filePath: string;
  private readonly _globalConfig: Config.GlobalConfig;
  private readonly _parts: Array<ShardPart>;
  private readonly _temporaryPath: string;
  private readonly _istanbulCoverage: IstanbulCoverageWriter;
  private _coverageReporter?: CoverageReporter;
  private _file?: number;
  private _hasSavedCoverage: boolean;
  private _savedFile?: Promise<void>;
  private _summary?: RunSummary;
  private _shardTests: Array<ListedTest>;
  private _testListHash: string;
  private _writeError?: unknown;

  constructor(globalConfig: Config.GlobalConfig, contexts: Array<TestContext>) {
    const {collectCoverage, saveShard, shard, shardDirectory} = globalConfig;
    invariant(shard && shardDirectory);

    if (saveShard === 'coverage' && !collectCoverage) {
      throw new ValidationError(
        'Validation Error',
        '`--saveShard=coverage` was specified, but no coverage is collected. Add `--coverage`.',
      );
    }

    this._contexts = contexts;
    this._globalConfig = globalConfig;
    this._filePath = path.join(
      shardDirectory,
      `shard-${shard.shardIndex}-${shard.shardCount}${SHARD_FILE_EXTENSION}`,
    );
    this._temporaryPath = `${this._filePath}.records.tmp`;
    this._compressedPath = `${this._filePath}.tmp`;
    this._parts = [];
    this._shardTests = [];
    this._testListHash = hashTestList([]);
    this._istanbulCoverage = new IstanbulCoverageWriter(record =>
      this._write(record),
    );
    this._hasSavedCoverage = false;
    if (saveShard !== 'results' && collectCoverage) {
      this._parts.push('coverage');
    }
    if (saveShard !== 'coverage') {
      this._parts.push('results');
    }

    fs.rmSync(this._filePath, {force: true});
    this._removeTemporaryFiles();
  }

  setCoverageReporter(coverageReporter: CoverageReporter): void {
    this._coverageReporter = coverageReporter;
  }

  setTestList(allTests: Array<Test>): void {
    this._testListHash = hashTestList(this._listTests(allTests));
  }

  setShardTests(tests: Array<Test>): void {
    this._shardTests = this._listTests(tests);
  }

  /** Must be called before the tests run. */
  open(
    tests: Array<Test>,
    {
      changedFiles,
      sourcesRelatedToTestsInChangedFiles,
    }: Pick<
      ReporterContext,
      'changedFiles' | 'sourcesRelatedToTestsInChangedFiles'
    >,
  ): void {
    const {
      collectCoverageFrom,
      coverageDirectory,
      coverageProvider,
      coverageThreshold,
      rootDir,
      seed,
      shard,
      showSeed,
      updateSnapshot,
    } = this._globalConfig;

    fs.mkdirSync(path.dirname(this._filePath), {recursive: true});
    this._file = fs.openSync(this._temporaryPath, 'w');
    this._write({
      changedFiles: changedFiles && [...changedFiles].sort(),
      coverageDirectory,
      coverageSettings: this.saves('coverage')
        ? {collectCoverageFrom, coverageProvider, coverageThreshold}
        : undefined,
      formatVersion: SHARD_FORMAT_VERSION,
      jestVersion: getVersion(),
      parts: this._parts,
      projectCoverageSettings: this.saves('coverage')
        ? getProjectCoverageSettings(rootDir, this._contexts)
        : undefined,
      projects: getProjectList(rootDir, this._contexts),
      projectsWithTests: [
        ...new Set(tests.map(({context}) => this._contexts.indexOf(context))),
      ],
      rootDir,
      seed,
      shard: shard!,
      shardTests: this._shardTests,
      showSeed: Boolean(showSeed),
      sourcesRelatedToTestsInChangedFiles:
        sourcesRelatedToTestsInChangedFiles &&
        [...sourcesRelatedToTestsInChangedFiles].sort(),
      startTime: Date.now(),
      testListHash: this._testListHash,
      testSelection: getTestSelection(this._globalConfig),
      tests: this.saves('results')
        ? tests.map(test => this._describeTest(test))
        : [],
      type: 'header',
      updateSnapshot,
    });
  }

  saves(part: ShardPart): boolean {
    return this._parts.includes(part);
  }

  onTestFileStart(test: Test): void {
    this._writeEvent({test: this._describeTest(test), type: 'test-file-start'});
  }

  onTestCaseStart(test: Test, info: Circus.TestCaseStartInfo): void {
    this._writeEvent({
      info,
      test: this._describeTest(test),
      type: 'test-case-start',
    });
  }

  onTestCaseResult(test: Test, result: TestCaseResult): void {
    this._writeEvent({
      result: packAssertionResult(result),
      test: this._describeTest(test),
      type: 'test-case-result',
    });
  }

  onTestFileResult(test: Test, testResult: TestResult): void {
    // With `--bail`, a worker can finish a file while the run ends. The saved
    // coverage lacks that file, so its result is left out too.
    if (this._hasSavedCoverage) {
      return;
    }

    this._writeEvent({
      coverage: this._saveTestCoverage(testResult),
      result: {
        ...testResult,
        coverage: undefined,
        testExecError: packTestExecError(testResult.testExecError),
        testResults: testResult.testResults.map(packAssertionResult),
        v8Coverage: undefined,
      },
      test: this._describeTest(test),
      type: 'test-file-result',
    });
  }

  saveRemovedSnapshotFiles(context: TestContext, files: Array<string>): void {
    if (this.saves('results') && files.length > 0) {
      this._write({
        files,
        project: this._contexts.indexOf(context),
        type: 'removed-snapshot-files',
      });
    }
  }

  saveCoverage(coverages: Iterable<RawCoverage>): void {
    if (!this.saves('coverage') || this._hasSavedCoverage) {
      return;
    }

    this._hasSavedCoverage = true;
    for (const coverage of coverages) {
      if (
        coverage.kind !== 'istanbul' ||
        !this._istanbulCoverage.writeTotal(coverage.data)
      ) {
        this._write({coverage, type: 'coverage'});
      }
    }
  }

  end(summary: RunSummary): void {
    this._summary ??= summary;
  }

  /** Until this is called, a merge reports the shard as missing. */
  commit(openHandles: Array<Error> = []): Promise<void> {
    // With `--bail`, several workers can get here, and each exits afterwards.
    this._savedFile ??= this._save(openHandles);
    return this._savedFile;
  }

  private async _save(openHandles: Array<Error>): Promise<void> {
    if (this._file === undefined) {
      return;
    }

    if (this._summary) {
      this._append({
        ...this._summary,
        openHandles: this.saves('results')
          ? openHandles.map(({message, name, stack}) => ({
              message,
              name,
              stack,
            }))
          : [],
        type: 'end',
      });
    }
    const file = this._file;
    this._file = undefined;

    try {
      fs.closeSync(file);
      if (this._writeError !== undefined) {
        throw this._writeError;
      }
      await pipeline(
        fs.createReadStream(this._temporaryPath),
        createGzip(),
        fs.createWriteStream(this._compressedPath),
      );
      fs.renameSync(this._compressedPath, this._filePath);
    } catch (error) {
      throw new Error(
        `Could not save the shard to ${this._filePath}: ${isError(error) ? error.message : error}`,
        {cause: error},
      );
    } finally {
      this._removeTemporaryFiles();
    }
  }

  private _removeTemporaryFiles(): void {
    fs.rmSync(this._temporaryPath, {force: true});
    fs.rmSync(this._compressedPath, {force: true});
  }

  private _saveTestCoverage(
    testResult: TestResult,
  ): SavedTestCoverage | undefined {
    if (!this.saves('coverage') || !this.saves('results')) {
      return undefined;
    }
    if (testResult.v8Coverage && this._coverageReporter) {
      return {
        kind: 'v8',
        results: this._coverageReporter.unstable_addV8Coverage(testResult),
      };
    }
    return (
      testResult.coverage &&
      this._istanbulCoverage.writeTestCoverage(testResult.coverage)
    );
  }

  private _listTests(tests: Array<Test>): Array<ListedTest> {
    return tests.map(({context, path: testPath}) => [
      this._contexts.indexOf(context),
      path.relative(this._globalConfig.rootDir, testPath),
    ]);
  }

  private _describeTest({context, duration, path}: Test): SavedTest {
    return {duration, path, project: this._contexts.indexOf(context)};
  }

  private _writeEvent(event: SavedEvent): void {
    if (this.saves('results')) {
      this._write(event);
    }
  }

  private _write(record: ShardRecord): void {
    // With `--bail`, workers can still report results after the run has ended.
    if (!this._summary) {
      this._append(record);
    }
  }

  // An error thrown here would be lost, or blamed on the test that is running.
  private _append(record: ShardRecord): void {
    if (this._file === undefined || this._writeError !== undefined) {
      return;
    }

    try {
      fs.writeFileSync(this._file, `${JSON.stringify(record)}\n`);
    } catch (error) {
      this._writeError = error;
    }
  }
}
