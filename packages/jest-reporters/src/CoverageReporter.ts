/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mergeProcessCovs} from '@bcoe/v8-coverage';
import type {EncodedSourceMap} from '@jridgewell/trace-mapping';
import chalk from 'chalk';
import {glob} from 'glob';
import * as fs from 'graceful-fs';
import istanbulCoverage, {type CoverageMap} from 'istanbul-lib-coverage';
import istanbulReport from 'istanbul-lib-report';
import libSourceMaps from 'istanbul-lib-source-maps';
import istanbulReports from 'istanbul-reports';
import v8toIstanbul from 'v8-to-istanbul';
import type {
  AggregatedResult,
  RuntimeTransformResult,
  Test,
  TestContext,
  TestResult,
  V8CoverageResult,
} from '@jest/test-result';
import type {Config} from '@jest/types';
import {clearLine, isInteractive} from 'jest-util';
import {type JestWorkerFarm, Worker} from 'jest-worker';
import BaseReporter from './BaseReporter';
import CoverageMerger from './CoverageMerger';
import createPnpVirtualResolver from './createPnpVirtualResolver';
import getWatermarks from './getWatermarks';
import hasExecutableCode from './hasExecutableCode';
import type {RawCoverage, RawCoverageTransform, ReporterContext} from './types';

type CoverageWorker = typeof import('./CoverageWorker');

// `sourceMap` holds the content for coverage from another machine, which has no
// file at `sourceMapPath`.
type V8Transform = RuntimeTransformResult & {sourceMap?: EncodedSourceMap};

type V8Script = {
  // Serialized function coverage and its occurrence count.
  coverages: Map<string, number>;
  /** Only set for raw coverage of a script that Jest did not transform. */
  source?: string;
  transform: V8Transform | undefined;
  url: string;
};

const FAIL_COLOR = chalk.bold.red;
const WARN_COLOR = chalk.bold.yellow;
const RUNNING_TEST_COLOR = chalk.bold.dim;

function getMaxCols(): number {
  if (process.stdout.columns) {
    return process.stdout.columns;
  }

  const envColumns = Number.parseInt(process.env.COLUMNS || '', 10);
  if (envColumns) {
    return envColumns;
  }

  const isCI =
    process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';

  if (isCI && !process.env.JEST_WORKER_ID) {
    return 80;
  }

  return Infinity;
}

type CoverageResult = {
  map: istanbulCoverage.CoverageMap;
  reportContext: istanbulReport.Context;
};

function logCollectionError(filename: string, error: any): void {
  console.error(
    chalk.red(
      [
        `Failed to collect coverage from ${filename}`,
        `ERROR: ${error.message}`,
        `STACK: ${error.stack}`,
      ].join('\n'),
    ),
  );
}

function findSourceMapPath(
  transform: RuntimeTransformResult | undefined,
): string | undefined {
  return transform?.sourceMapPath && fs.existsSync(transform.sourceMapPath)
    ? transform.sourceMapPath
    : undefined;
}

function readSourceMap(
  transform: V8Transform | undefined,
): EncodedSourceMap | undefined {
  if (transform?.sourceMap) {
    return transform.sourceMap;
  }

  const sourceMapPath = findSourceMapPath(transform);

  return sourceMapPath
    ? JSON.parse(fs.readFileSync(sourceMapPath, 'utf8'))
    : undefined;
}

const SOURCE_MAP_COMMENT =
  /\/[*/][#@][\t ]+sourceMappingURL=([^\s"'*`]+)[\t ]*(?:\*\/[\t ]*)?$/gm;

// For code that Jest did not transform. The original code is added, because
// `v8-to-istanbul` needs it, and another machine can lack the files.
function readExternalSourceMap(
  code: string,
  url: string,
): EncodedSourceMap | undefined {
  const sourceMapUrl = code.matchAll(SOURCE_MAP_COMMENT).toArray().at(-1)?.[1];
  if (!sourceMapUrl || sourceMapUrl.startsWith('data:')) {
    return undefined;
  }

  const directory = path.dirname(url);
  try {
    const sourceMap: EncodedSourceMap = JSON.parse(
      fs.readFileSync(path.resolve(directory, sourceMapUrl), 'utf8'),
    );
    const sourceRoot = sourceMap.sourceRoot?.replace('file://', '') ?? '';
    // Has to find the same files as `_resolveSource` in `v8-to-istanbul`
    const resolveSource = (source: string) =>
      source.startsWith('file://')
        ? fileURLToPath(source)
        : path.resolve(
            directory,
            path.join(sourceRoot, source.replace(/^webpack:\/\//, '')),
          );

    return {
      ...sourceMap,
      sourcesContent: sourceMap.sources.map(
        (source, index) =>
          sourceMap.sourcesContent?.[index] ??
          fs.readFileSync(resolveSource(source!), 'utf8'),
      ),
    };
  } catch {
    // The conversion cannot use such a map either, and reports the code itself.
    return undefined;
  }
}

const INLINE_SOURCE_MAP = /(?<=\/\/# sourceMappingURL=data:)\S+(?=\s*$)/;

// The spaces keep the length, because a range of V8 can end after the map.
const blankInlineSourceMap = (code: string) =>
  code.replace(INLINE_SOURCE_MAP, map => ' '.repeat(map.length));

const getSavedOriginalCode = ({code, sourceMap}: RawCoverageTransform) =>
  sourceMap?.sourcesContent?.[0] ?? code;

function trimTransform(
  code: string,
  originalCode: string,
  sourceMap?: EncodedSourceMap,
): RawCoverageTransform {
  const transform: RawCoverageTransform = {
    code: sourceMap ? blankInlineSourceMap(code) : code,
    sourceMap,
  };

  return getSavedOriginalCode(transform) === originalCode
    ? transform
    : {...transform, originalCode};
}

function getRawCode({
  source,
  transform,
  url,
}: V8Script): Pick<Extract<RawCoverage, {kind: 'v8'}>, 'source' | 'transform'> {
  if (source !== undefined) {
    return {source};
  }
  if (!transform && !fs.existsSync(url)) {
    return {};
  }

  const code = transform?.code ?? fs.readFileSync(url, 'utf8');
  const sourceMap =
    readSourceMap(transform) ?? readExternalSourceMap(code, url);
  if (!transform && !sourceMap) {
    return {source: code};
  }

  const originalCode =
    transform?.originalCode ?? sourceMap?.sourcesContent?.[0] ?? code;
  return {transform: trimTransform(code, originalCode, sourceMap)};
}

async function loadV8Converter(
  {source: savedSource, transform, url}: V8Script,
  sourceMap: EncodedSourceMap | undefined,
) {
  if (transform && sourceMap) {
    const converter = v8toIstanbul(url, 0, {
      originalSource: transform.originalCode,
      source: transform.code,
      sourceMap: {sourcemap: {file: url, ...sourceMap}},
    });
    await converter.load();
    return converter;
  }

  const source = transform?.code ?? savedSource ?? fs.readFileSync(url, 'utf8');

  try {
    const converter = v8toIstanbul(url, 0, {source});
    await converter.load();
    return converter;
  } catch {
    // Loading follows `sourceMappingURL` comments, and throws if the map or its
    // source is missing. The replacement keeps the length, so offsets still fit.
    const converter = v8toIstanbul(url, 0, {
      source: source.replaceAll('sourceMappingURL=', 'sourceMappingUrl='),
    });
    await converter.load();
    return converter;
  }
}

export default class CoverageReporter extends BaseReporter {
  private readonly _context: ReporterContext;
  private readonly _coverageMap: istanbulCoverage.CoverageMap;
  private readonly _coverageMerger: CoverageMerger;
  private readonly _globalConfig: Config.GlobalConfig;
  private _coverageSource?: 'raw coverage' | 'test results';
  private _isPrepared: boolean;
  private _preparedCoverage?: Promise<CoverageResult>;
  private readonly _resolvePnpVirtual: (filePath: string) => string;
  private readonly _sourceMapStore: libSourceMaps.MapStore;
  private readonly _unreadableFiles: Set<string>;
  private readonly _v8ScriptsByUrl: Map<string, Array<V8Script>>;

  static readonly filename = __filename;

  constructor(globalConfig: Config.GlobalConfig, context: ReporterContext) {
    super();
    this._context = context;
    this._coverageMap = istanbulCoverage.createCoverageMap({});
    this._coverageMerger = new CoverageMerger(this._coverageMap);
    this._globalConfig = globalConfig;
    this._isPrepared = false;
    this._resolvePnpVirtual = createPnpVirtualResolver(globalConfig.rootDir);
    this._sourceMapStore = libSourceMaps.createSourceMapStore();
    this._unreadableFiles = new Set();
    this._v8ScriptsByUrl = new Map();
  }

  override onTestResult(_test: Test, testResult: TestResult): void {
    if (testResult.v8Coverage || testResult.coverage) {
      this._setCoverageSource('test results');
    }

    if (testResult.v8Coverage) {
      for (const {codeTransformResult, result} of testResult.v8Coverage) {
        this._addV8Coverage(codeTransformResult, result);
      }
      return;
    }

    if (testResult.coverage) {
      this._coverageMerger.merge(testResult.coverage);
    }
  }

  private _addV8Coverage(
    codeTransformResult: RuntimeTransformResult | undefined,
    {functions, url}: V8CoverageResult[number]['result'],
  ): void {
    const script = this._findV8Script(url, codeTransformResult);
    this._addV8Functions(script, JSON.stringify(functions), 1);
  }

  private _addV8Functions(
    {coverages}: V8Script,
    functions: string,
    count: number,
  ): void {
    coverages.set(functions, (coverages.get(functions) ?? 0) + count);
  }

  // V8 offsets only line up when projects compile a file to the same code.
  private _findV8Script(
    scriptUrl: string,
    codeTransformResult: V8Transform | undefined,
    source?: string,
  ): V8Script {
    const url = this._resolvePnpVirtual(scriptUrl);
    const scripts = this._v8ScriptsByUrl.get(url) ?? [];
    this._v8ScriptsByUrl.set(url, scripts);

    let script = scripts.find(
      other =>
        other.transform?.code === codeTransformResult?.code &&
        other.source === source,
    );

    if (script) {
      // Projects can compile a file to the same code, but not all with a map
      if (
        !script.transform?.sourceMap &&
        (codeTransformResult?.sourceMap ||
          script.transform?.sourceMapPath !==
            codeTransformResult?.sourceMapPath) &&
        !findSourceMapPath(script.transform)
      ) {
        script.transform = codeTransformResult;
      }
    } else {
      script = {
        coverages: new Map(),
        source,
        transform: codeTransformResult,
        url,
      };
      scripts.push(script);
    }

    return script;
  }

  // V8 results of the same script would not match: the inline source map is
  // missing from raw coverage, and the code of untransformed scripts from tests.
  private _setCoverageSource(source: 'raw coverage' | 'test results'): void {
    if (this._coverageSource && this._coverageSource !== source) {
      throw new Error(
        'A `CoverageReporter` cannot combine raw coverage with the coverage of test results. Add the raw coverage of both to another reporter.',
      );
    }
    this._coverageSource = source;
  }

  // Creating the map adds the untested files.
  private _assertNotPrepared(): void {
    if (this._isPrepared) {
      throw new Error(
        'Raw coverage can only be read and added before the coverage map is created.',
      );
    }
  }

  /**
   * Coverage of the files that tests loaded, before it is converted. Can change
   * in any release. Throws once the coverage map is created, which is before
   * Jest calls `onRunComplete` of any reporter.
   */
  *unstable_getRawCoverage(): Generator<RawCoverage> {
    this._assertNotPrepared();

    for (const filePath of this._coverageMap.files()) {
      yield {
        data: {...this._coverageMap.fileCoverageFor(filePath).data},
        kind: 'istanbul',
      };
    }

    for (const url of this._unreadableFiles) {
      yield {kind: 'unreadable', url};
    }

    for (const script of this._v8ScriptsByUrl.values().toArray().flat()) {
      let rawCode: ReturnType<typeof getRawCode>;
      try {
        rawCode = getRawCode(script);
      } catch {
        // Converting the script for the report of this reporter logs the error.
        yield {kind: 'unreadable', url: script.url};
        continue;
      }

      yield {
        kind: 'v8',
        ...rawCode,
        results: Array.from(script.coverages, ([functions, count]) => ({
          count,
          functions,
        })),
        url: script.url,
      };
    }
  }

  /**
   * Adds coverage from `unstable_getRawCoverage` of a reporter with the same
   * `coverageProvider`. An item that is added twice counts twice. Can change in
   * any release. Throws once the coverage map or the reports are created, and if
   * this reporter has the coverage of test results.
   */
  unstable_addRawCoverage(coverage: RawCoverage): void {
    this._assertNotPrepared();
    if (
      coverage.kind !== 'istanbul' &&
      this._globalConfig.coverageProvider !== 'v8'
    ) {
      throw new Error(
        "Raw coverage from V8 can only be added with `coverageProvider: 'v8'`.",
      );
    }
    this._setCoverageSource('raw coverage');

    if (coverage.kind === 'istanbul') {
      const {data} = coverage;
      this._coverageMerger.merge({[data.path]: {...data}});
      return;
    }
    if (coverage.kind === 'unreadable') {
      this._unreadableFiles.add(this._resolvePnpVirtual(coverage.url));
      return;
    }

    const {results, source, transform, url} = coverage;
    const codeTransformResult: V8Transform | undefined = transform && {
      ...transform,
      originalCode: transform.originalCode ?? getSavedOriginalCode(transform),
      sourceMapPath: null,
    };
    const script = this._findV8Script(url, codeTransformResult, source);
    for (const {count, functions} of results) {
      this._addV8Functions(script, functions, count);
    }
  }

  async getCoverageMap(testContexts: Set<TestContext>): Promise<CoverageMap> {
    const {map} = await this._prepareCoverage(testContexts);
    return map;
  }

  override async onRunComplete(
    testContexts: Set<TestContext>,
    aggregatedResults: AggregatedResult,
  ): Promise<void> {
    const {map, reportContext} = await this._prepareCoverage(testContexts);
    this._preparedCoverage = undefined;

    try {
      let coverageReporters = this._globalConfig.coverageReporters || [];

      if (!this._globalConfig.useStderr && coverageReporters.length === 0) {
        coverageReporters = ['text-summary'];
      }
      for (let reporter of coverageReporters) {
        let additionalOptions = {};
        if (Array.isArray(reporter)) {
          [reporter, additionalOptions] = reporter;
        }
        istanbulReports
          .create(reporter, {
            maxCols: getMaxCols(),
            ...additionalOptions,
          })
          .execute(reportContext);
      }
      aggregatedResults.coverageMap = map;
    } catch (error: any) {
      this._setError(error);
      console.error(
        chalk.red(`
        Failed to write coverage reports:
        ERROR: ${error.toString()}
        STACK: ${error.stack}
      `),
      );
    }

    this._checkThreshold(map);
  }

  private _prepareCoverage(
    testContexts: Set<TestContext>,
  ): Promise<CoverageResult> {
    this._isPrepared = true;
    return (this._preparedCoverage ??= this._addUntestedFiles(
      testContexts,
    ).then(() => this._getCoverageResult()));
  }

  private async _addUntestedFiles(
    testContexts: Set<TestContext>,
  ): Promise<void> {
    const candidateConfigsByPath = new Map<
      string,
      Array<Config.ProjectConfig>
    >();

    for (const context of testContexts) {
      const config = context.config;
      const hasGlobalCollect =
        this._globalConfig.collectCoverageFrom &&
        this._globalConfig.collectCoverageFrom.length > 0;

      const globs = hasGlobalCollect
        ? this._globalConfig.collectCoverageFrom!
        : config.collectCoverageFrom;

      const rootDir = hasGlobalCollect
        ? this._globalConfig.rootDir
        : config.rootDir;

      if (globs && globs.length > 0) {
        for (const filePath of context.hasteFS.matchFilesWithGlob(
          globs,
          rootDir,
        )) {
          let configs = candidateConfigsByPath.get(filePath);
          if (!configs) {
            configs = [];
            candidateConfigsByPath.set(filePath, configs);
          }
          if (!configs.includes(config)) {
            configs.push(config);
          }
        }
      }
    }

    if (candidateConfigsByPath.size === 0) {
      return;
    }

    const testedFiles = new Set([
      ...this._unreadableFiles,
      ...this._v8ScriptsByUrl.keys(),
      ...Object.keys(this._coverageMap.data ?? {}).map(this._resolvePnpVirtual),
    ]);
    for (const filename of candidateConfigsByPath.keys()) {
      if (testedFiles.has(filename)) {
        candidateConfigsByPath.delete(filename);
      }
    }

    if (candidateConfigsByPath.size === 0) {
      return;
    }

    if (isInteractive) {
      process.stderr.write(
        RUNNING_TEST_COLOR('Running coverage on untested files...'),
      );
    }

    let worker:
      JestWorkerFarm<CoverageWorker> | typeof import('./CoverageWorker');

    if (this._globalConfig.maxWorkers <= 1) {
      worker = require('./CoverageWorker');
    } else {
      worker = new Worker(require.resolve('./CoverageWorker'), {
        enableWorkerThreads: this._globalConfig.workerThreads,
        exposedMethods: ['worker'],
        forkOptions: {serialization: 'json'},
        maxRetries: 2,
        numWorkers: Math.min(
          this._globalConfig.maxWorkers,
          candidateConfigsByPath.size,
        ),
      }) as JestWorkerFarm<CoverageWorker>;
    }

    const instrumentation = [...candidateConfigsByPath].map(
      async ([filename, configs]) => {
        if ('worker' in worker) {
          for (const config of configs) {
            try {
              const result = await worker.worker({
                config,
                context: {
                  changedFiles: this._context.changedFiles && [
                    ...this._context.changedFiles,
                  ],
                  sourcesRelatedToTestsInChangedFiles: this._context
                    .sourcesRelatedToTestsInChangedFiles && [
                    ...this._context.sourcesRelatedToTestsInChangedFiles,
                  ],
                },
                globalConfig: this._globalConfig,
                path: filename,
              });

              if (result) {
                if (result.kind === 'V8Coverage') {
                  this._addV8Coverage(undefined, result.result);
                } else {
                  this._coverageMap.addFileCoverage(result.coverage);
                }
                break;
              }
            } catch (error: any) {
              logCollectionError(filename, error);
              break;
            }
          }
        }
      },
    );

    try {
      await Promise.all(instrumentation);
    } catch {
      // Do nothing; errors were reported earlier to the console.
    }

    if (isInteractive) {
      clearLine(process.stderr);
    }

    if (worker && 'end' in worker && typeof worker.end === 'function') {
      await worker.end();
    }
  }

  private _checkThreshold(map: istanbulCoverage.CoverageMap) {
    const {coverageThreshold, shard} = this._globalConfig;

    // A shard runs a subset of the test files, so the coverage it collects is
    // a subset of the project's. Every file the shard did not exercise is
    // still reported, at zero, so a threshold checked here is checked against
    // a run that was never meant to cover everything - it fails for the shards
    // and passes for none of them, whatever the code actually covers.
    //
    // The check is skipped rather than adjusted because there is no adjustment
    // to make: the number a `global` threshold is about is the whole project's
    // coverage, and no single shard has it. Jest has no step that merges the
    // shards' coverage or checks a threshold against a report it did not just
    // produce, so enforcing a whole-project number happens outside Jest
    // (#12751).
    //
    // `--shard=1/1` is a complete run, so it keeps its thresholds.
    if (coverageThreshold && shard && shard.shardCount > 1) {
      this.log(
        WARN_COLOR(
          'Jest: Coverage thresholds are not checked when running a shard, ' +
            `as shard ${shard.shardIndex}/${shard.shardCount} only covers ` +
            'part of the project. Jest cannot merge coverage across shards, ' +
            'so enforce a whole-project threshold outside Jest, against the ' +
            'merged coverage from every shard.',
        ),
      );
      return;
    }

    if (!coverageThreshold) {
      return;
    }

    function check(
      name: string,
      thresholds: Config.CoverageThresholdValue,
      actuals: istanbulCoverage.CoverageSummaryData,
    ) {
      return (
        ['statements', 'branches', 'lines', 'functions'] as Array<
          keyof istanbulCoverage.CoverageSummaryData
        >
      ).reduce<Array<string>>((errors, key) => {
        const actual = actuals[key].pct;
        const actualUncovered = actuals[key].total - actuals[key].covered;
        const threshold = thresholds[key];

        if (threshold !== undefined) {
          if (threshold < 0) {
            if (-threshold < actualUncovered) {
              errors.push(
                `Jest: Uncovered count for ${key} (${actualUncovered}) ` +
                  `exceeds ${name} threshold (${-threshold})`,
              );
            }
          } else if (actual < threshold) {
            errors.push(
              `Jest: Coverage for ${key} (${actual}%) does not meet "${name}" threshold (${threshold}%)`,
            );
          }
        }
        return errors;
      }, []);
    }

    const THRESHOLD_GROUP_TYPES = {
      GLOB: 'glob',
      GLOBAL: 'global',
      PATH: 'path',
    };
    const coveredFiles = map.files();
    const thresholdGroups = Object.keys(coverageThreshold);
    const groupTypeByThresholdGroup: {[index: string]: string} = {};
    const filesByGlob = new Map<string, Set<string>>();

    const coveredFilesSortedIntoThresholdGroup = coveredFiles.reduce<
      Array<[string, string | undefined]>
    >((files, file) => {
      const pathOrGlobMatches = thresholdGroups.reduce<Array<[string, string]>>(
        (agg, thresholdGroup) => {
          // Skip 'global' here as it will be handled separately for all files
          if (thresholdGroup === THRESHOLD_GROUP_TYPES.GLOBAL) {
            return agg;
          }

          const resolvedThresholdGroup = path.resolve(thresholdGroup);
          const directoryPrefix = resolvedThresholdGroup.endsWith(path.sep)
            ? resolvedThresholdGroup
            : resolvedThresholdGroup + path.sep;
          // A trailing separator makes the threshold directory-only, so
          // "foo/" cannot match a file named "foo" (see #12703).
          const absoluteThresholdGroup =
            thresholdGroup.endsWith(path.sep) ||
            (process.platform === 'win32' && thresholdGroup.endsWith('/'))
              ? directoryPrefix
              : resolvedThresholdGroup;

          if (
            file === absoluteThresholdGroup ||
            file.startsWith(directoryPrefix)
          ) {
            groupTypeByThresholdGroup[thresholdGroup] =
              THRESHOLD_GROUP_TYPES.PATH;
            agg.push([file, thresholdGroup]);
            return agg;
          }

          // Resolving the pattern first would treat brackets in the working
          // directory as part of the glob.
          let matches = filesByGlob.get(thresholdGroup);
          if (!matches) {
            matches = new Set(
              glob.sync(thresholdGroup, {
                absolute: true,
                windowsPathsNoEscape: true,
              }),
            );
            filesByGlob.set(thresholdGroup, matches);
          }

          if (matches.has(file)) {
            groupTypeByThresholdGroup[thresholdGroup] =
              THRESHOLD_GROUP_TYPES.GLOB;
            agg.push([file, thresholdGroup]);
            return agg;
          }

          return agg;
        },
        [],
      );

      if (pathOrGlobMatches.length > 0) {
        files.push(...pathOrGlobMatches);
        return files;
      }

      // Neither a glob or a path? Toss it in global if there's a global threshold:
      if (thresholdGroups.includes(THRESHOLD_GROUP_TYPES.GLOBAL)) {
        groupTypeByThresholdGroup[THRESHOLD_GROUP_TYPES.GLOBAL] =
          THRESHOLD_GROUP_TYPES.GLOBAL;
        files.push([file, THRESHOLD_GROUP_TYPES.GLOBAL]);
        return files;
      }

      // A covered file that doesn't have a threshold:
      files.push([file, undefined]);

      return files;
    }, []);

    // Mark global threshold group if it exists
    if (thresholdGroups.includes(THRESHOLD_GROUP_TYPES.GLOBAL)) {
      groupTypeByThresholdGroup[THRESHOLD_GROUP_TYPES.GLOBAL] =
        THRESHOLD_GROUP_TYPES.GLOBAL;
    }

    const getFilesInThresholdGroup = (thresholdGroup: string) =>
      coveredFilesSortedIntoThresholdGroup
        .filter(fileAndGroup => fileAndGroup[1] === thresholdGroup)
        .map(fileAndGroup => fileAndGroup[0]);

    function combineCoverage(filePaths: Array<string>) {
      return filePaths
        .map(filePath => map.fileCoverageFor(filePath))
        .reduce(
          (
            combinedCoverage:
              istanbulCoverage.CoverageSummary | null | undefined,
            nextFileCoverage: istanbulCoverage.FileCoverage,
          ) => {
            if (combinedCoverage === undefined || combinedCoverage === null) {
              return nextFileCoverage.toSummary();
            }
            return combinedCoverage.merge(nextFileCoverage.toSummary());
          },
          undefined,
        );
    }

    let errors: Array<string> = [];

    for (const thresholdGroup of thresholdGroups) {
      switch (groupTypeByThresholdGroup[thresholdGroup]) {
        case THRESHOLD_GROUP_TYPES.GLOBAL: {
          const globalFiles = getFilesInThresholdGroup(
            THRESHOLD_GROUP_TYPES.GLOBAL,
          );
          const coverage = combineCoverage(
            globalFiles.length > 0 ? globalFiles : coveredFiles,
          );
          if (coverage) {
            errors = [
              ...errors,
              ...check(
                thresholdGroup,
                coverageThreshold[thresholdGroup],
                coverage,
              ),
            ];
          }
          break;
        }
        case THRESHOLD_GROUP_TYPES.PATH: {
          const coverage = combineCoverage(
            getFilesInThresholdGroup(thresholdGroup),
          );
          if (coverage) {
            errors = [
              ...errors,
              ...check(
                thresholdGroup,
                coverageThreshold[thresholdGroup],
                coverage,
              ),
            ];
          }
          break;
        }
        case THRESHOLD_GROUP_TYPES.GLOB:
          for (const fileMatchingGlob of getFilesInThresholdGroup(
            thresholdGroup,
          )) {
            errors = [
              ...errors,
              ...check(
                fileMatchingGlob,
                coverageThreshold[thresholdGroup],
                map.fileCoverageFor(fileMatchingGlob).toSummary(),
              ),
            ];
          }

          break;
        default:
          // If the file specified by path is not found, error is returned.
          if (thresholdGroup !== THRESHOLD_GROUP_TYPES.GLOBAL) {
            errors = [
              ...errors,
              `Jest: Coverage data for ${thresholdGroup} was not found.`,
            ];
          }
        // Sometimes all files in the coverage data are matched by
        // PATH and GLOB threshold groups in which case, don't error when
        // the global threshold group doesn't match any files.
      }
    }

    errors = errors.filter(
      err => err !== undefined && err !== null && err.length > 0,
    );

    if (errors.length === 0) {
      return;
    }

    this.log(`${FAIL_COLOR(errors.join('\n'))}`);
    this._setError(new Error(errors.join('\n')));
  }

  private async _convertV8Script(
    script: V8Script,
    sourcesNotOnDisk: Map<string, string>,
  ): Promise<istanbulCoverage.CoverageMapData> {
    const {coverages, source: savedSource, transform, url} = script;

    try {
      const sourceMap = readSourceMap(transform);
      const converter = await loadV8Converter(script, sourceMap);
      // Merge once: staged merges can alter branch coverage. Two weighted
      // copies preserve the merge's single-vs-repeated function behavior.
      const merged = mergeProcessCovs(
        coverages
          .entries()
          .flatMap(([key, count]) => {
            const functions: V8CoverageResult[number]['result']['functions'] =
              JSON.parse(key);

            return (count === 1 ? [1] : [1, count - 1]).map(multiplier => ({
              result: [
                {
                  functions: functions.map(fn => ({
                    ...fn,
                    ranges: fn.ranges.map(range => ({
                      ...range,
                      count: range.count * multiplier,
                    })),
                  })),
                  scriptId: '0',
                  url,
                },
              ],
            }));
          })
          .toArray(),
      );
      converter.applyCoverage(merged.result[0].functions);
      const coverageData = converter.toIstanbul();
      // The only source in a map is the transformed file, whatever its name
      const hasSingleSource = sourceMap?.sources.length === 1;

      for (const [index, filePath] of Object.keys(coverageData).entries()) {
        const realPath = this._resolvePnpVirtual(filePath);
        if (realPath !== filePath) {
          // Keep the original key until Istanbul merges entries by their paths.
          coverageData[filePath].path = realPath;
        }
        const source =
          sourceMap?.sourcesContent?.[index] ??
          (hasSingleSource || realPath === url
            ? (transform?.originalCode ?? savedSource)
            : undefined);

        if (source != null && !fs.existsSync(realPath)) {
          sourcesNotOnDisk.set(realPath, source);
        }
      }

      if (transform && !hasExecutableCode(transform.code)) {
        return Object.fromEntries(
          Object.values(coverageData).map(({path}) => [
            path,
            istanbulCoverage.createFileCoverage(path).data,
          ]),
        );
      }

      return coverageData;
    } catch (error) {
      logCollectionError(url, error);
      return {};
    }
  }

  private async _getCoverageResult(): Promise<CoverageResult> {
    if (this._globalConfig.coverageProvider === 'v8') {
      const map = istanbulCoverage.createCoverageMap({});
      const sourcesNotOnDisk = new Map<string, string>();

      const convertedScripts = await Promise.all(
        this._v8ScriptsByUrl
          .values()
          .toArray()
          .flat()
          .map(script => this._convertV8Script(script, sourcesNotOnDisk)),
      );

      for (const coverage of convertedScripts) {
        map.merge(coverage);
      }

      // Files without executable code, which V8 has no results for
      map.merge(this._coverageMap);

      const reportContext = istanbulReport.createContext({
        coverageMap: map,
        dir: this._globalConfig.coverageDirectory,
        sourceFinder: filePath =>
          sourcesNotOnDisk.get(filePath) ?? fs.readFileSync(filePath, 'utf8'),
        watermarks: getWatermarks(this._globalConfig),
      });

      return {map, reportContext};
    }

    const {sourceFinder} = this._sourceMapStore;
    let map = await this._sourceMapStore.transformCoverage(this._coverageMap);
    const virtualPaths = new Map<string, string>();

    if (process.versions.pnp) {
      // Wait for the source maps, as the code of a virtual path can differ
      const mapWithVirtualPaths = map;
      map = istanbulCoverage.createCoverageMap({});

      for (const filePath of mapWithVirtualPaths.files()) {
        const realPath = this._resolvePnpVirtual(filePath);
        const {data} = mapWithVirtualPaths.fileCoverageFor(filePath);
        map.addFileCoverage({...data, path: realPath});
        if (realPath !== filePath) {
          virtualPaths.set(realPath, filePath);
        }
      }
    }

    const reportContext = istanbulReport.createContext({
      coverageMap: map,
      dir: this._globalConfig.coverageDirectory,
      sourceFinder: filePath => {
        try {
          return sourceFinder(filePath);
        } catch (error) {
          const virtualPath = virtualPaths.get(filePath);
          if (virtualPath === undefined) {
            throw error;
          }
          return sourceFinder(virtualPath);
        }
      },
      watermarks: getWatermarks(this._globalConfig),
    });

    return {map, reportContext};
  }
}
