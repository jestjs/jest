/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {mergeProcessCovs} from '@bcoe/v8-coverage';
import type {EncodedSourceMap} from '@jridgewell/trace-mapping';
import chalk from 'chalk';
import {glob} from 'glob';
import * as fs from 'graceful-fs';
/* eslint-disable import-x/default */
import istanbulCoverage from 'istanbul-lib-coverage';
import istanbulReport from 'istanbul-lib-report';
import libSourceMaps from 'istanbul-lib-source-maps';
import istanbulReports from 'istanbul-reports';
/* eslint-enable import-x/default */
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
import getWatermarks from './getWatermarks';
import type {ReporterContext} from './types';

type CoverageWorker = typeof import('./CoverageWorker');

type V8Script = {
  coverages: Array<V8CoverageResult[number]['result']>;
  transform: RuntimeTransformResult | undefined;
  url: string;
};

const FAIL_COLOR = chalk.bold.red;
const RUNNING_TEST_COLOR = chalk.bold.dim;

// Maximum number of unmerged V8 script coverages kept in memory before they
// are merged into the running total. Without this, every test file's raw V8
// coverage output is retained until the end of the run, growing the main
// process memory without bound on large codebases (see #14287).
const V8_COVERAGE_MERGE_THRESHOLD = 10_000;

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
  transform: RuntimeTransformResult | undefined,
): EncodedSourceMap | undefined {
  const sourceMapPath = findSourceMapPath(transform);

  return sourceMapPath
    ? JSON.parse(fs.readFileSync(sourceMapPath, 'utf8'))
    : undefined;
}

async function loadV8Converter(
  {transform, url}: V8Script,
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

  const source = transform?.code ?? fs.readFileSync(url, 'utf8');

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
  private readonly _globalConfig: Config.GlobalConfig;
  private _preparedCoverage?: Promise<CoverageResult>;
  private readonly _sourceMapStore: libSourceMaps.MapStore;
  private readonly _v8CoverageResults: Array<V8CoverageResult>;
  private _v8MergedScripts: Array<V8Script>;
  private _v8UnmergedScriptCoverageCount: number;

  static readonly filename = __filename;

  constructor(globalConfig: Config.GlobalConfig, context: ReporterContext) {
    super();
    this._context = context;
    this._coverageMap = istanbulCoverage.createCoverageMap({});
    this._globalConfig = globalConfig;
    this._sourceMapStore = libSourceMaps.createSourceMapStore();
    this._v8CoverageResults = [];
    this._v8MergedScripts = [];
    this._v8UnmergedScriptCoverageCount = 0;
  }

  override onTestResult(_test: Test, testResult: TestResult): void {
    if (testResult.v8Coverage) {
      this._addV8CoverageResult(testResult.v8Coverage);
      return;
    }

    if (testResult.coverage) {
      this._coverageMap.merge(testResult.coverage);
    }
  }

  // Once the pending results grow past the threshold, they are merged into
  // the running total and the raw chunks are dropped, so main process memory
  // stays bounded instead of accumulating every test file's raw output.
  private _addV8CoverageResult(v8Coverage: V8CoverageResult): void {
    this._v8CoverageResults.push(v8Coverage);
    this._v8UnmergedScriptCoverageCount += v8Coverage.length;

    if (this._v8UnmergedScriptCoverageCount >= V8_COVERAGE_MERGE_THRESHOLD) {
      this._mergeV8CoverageResults();
    }
  }

  private _mergeV8CoverageResults(): void {
    // Grouping keeps scripts compiled to different code apart, same as the
    // end-of-run conversion, so merged offsets still line up per transform.
    this._v8MergedScripts = this._groupV8Scripts().map(script => ({
      coverages: [
        mergeProcessCovs(
          script.coverages.map(coverage => ({result: [coverage]})),
        ).result[0],
      ],
      transform: script.transform,
      url: script.url,
    }));
    this._v8CoverageResults.length = 0;
    this._v8UnmergedScriptCoverageCount = 0;
  }

  async getCoverageMap(
    testContexts: Set<TestContext>,
  ): Promise<istanbulCoverage.CoverageMap> {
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
      const coverageReporters = this._globalConfig.coverageReporters || [];

      if (!this._globalConfig.useStderr && coverageReporters.length === 0) {
        coverageReporters.push('text-summary');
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
        numWorkers: this._globalConfig.maxWorkers,
      }) as JestWorkerFarm<CoverageWorker>;
    }

    const filesWithV8Coverage = new Set([
      ...this._v8MergedScripts.map(script => script.url),
      ...this._v8CoverageResults.flat().map(({result}) => result.url),
    ]);

    const instrumentation = [...candidateConfigsByPath].map(
      async ([filename, configs]) => {
        if (
          !filesWithV8Coverage.has(filename) &&
          (!this._coverageMap.data || !this._coverageMap.data[filename]) &&
          'worker' in worker
        ) {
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
                  this._addV8CoverageResult([
                    {codeTransformResult: undefined, result: result.result},
                  ]);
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
    const {coverageThreshold} = this._globalConfig;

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
    const filesByGlob: {[index: string]: Array<string>} = {};

    const coveredFilesSortedIntoThresholdGroup = coveredFiles.reduce<
      Array<[string, string | undefined]>
    >((files, file) => {
      const pathOrGlobMatches = thresholdGroups.reduce<Array<[string, string]>>(
        (agg, thresholdGroup) => {
          // Skip 'global' here as it will be handled separately for all files
          if (thresholdGroup === THRESHOLD_GROUP_TYPES.GLOBAL) {
            return agg;
          }

          // Preserve trailing slash, but not required if root dir
          // See https://github.com/jestjs/jest/issues/12703
          const resolvedThresholdGroup = path.resolve(thresholdGroup);
          const suffix =
            (thresholdGroup.endsWith(path.sep) ||
              (process.platform === 'win32' && thresholdGroup.endsWith('/'))) &&
            !resolvedThresholdGroup.endsWith(path.sep)
              ? path.sep
              : '';
          const absoluteThresholdGroup = `${resolvedThresholdGroup}${suffix}`;

          // The threshold group might be a path:

          if (file.indexOf(absoluteThresholdGroup) === 0) {
            groupTypeByThresholdGroup[thresholdGroup] =
              THRESHOLD_GROUP_TYPES.PATH;
            agg.push([file, thresholdGroup]);
            return agg;
          }

          // If the threshold group is not a path it might be a glob:

          // Note: glob.sync is slow. By memoizing the files matching each glob
          // (rather than recalculating it for each covered file) we save a tonne
          // of execution time.
          if (filesByGlob[absoluteThresholdGroup] === undefined) {
            filesByGlob[absoluteThresholdGroup] = glob
              .sync(absoluteThresholdGroup, {windowsPathsNoEscape: true})
              .map(filePath => path.resolve(filePath));
          }

          if (filesByGlob[absoluteThresholdGroup].includes(file)) {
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

  // V8 reports offsets into the compiled code, so results for the same file only
  // line up if every project compiled it to the same code.
  private _groupV8Scripts(): Array<V8Script> {
    const scriptsByUrl = new Map<string, Array<V8Script>>();

    const mergedResults = this._v8MergedScripts.flatMap(script =>
      script.coverages.map(result => ({
        codeTransformResult: script.transform,
        result,
      })),
    );

    for (const {codeTransformResult, result} of [
      ...mergedResults,
      ...this._v8CoverageResults.flat(),
    ]) {
      const scripts = scriptsByUrl.get(result.url) ?? [];
      scriptsByUrl.set(result.url, scripts);

      const script = scripts.find(
        ({transform}) => transform?.code === codeTransformResult?.code,
      );

      if (script) {
        script.coverages.push(result);

        // Projects can compile a file to the same code, but not all with a map
        if (
          script.transform?.sourceMapPath !==
            codeTransformResult?.sourceMapPath &&
          !findSourceMapPath(script.transform)
        ) {
          script.transform = codeTransformResult;
        }
      } else {
        scripts.push({
          coverages: [result],
          transform: codeTransformResult,
          url: result.url,
        });
      }
    }

    return scriptsByUrl.values().toArray().flat();
  }

  private async _convertV8Script(
    script: V8Script,
    sourcesNotOnDisk: Map<string, string>,
  ): Promise<istanbulCoverage.CoverageMapData> {
    const {coverages, transform, url} = script;

    try {
      const sourceMap = readSourceMap(transform);
      const converter = await loadV8Converter(script, sourceMap);
      const merged = mergeProcessCovs(
        coverages.map(coverage => ({result: [coverage]})),
      );
      converter.applyCoverage(merged.result[0].functions);
      const coverageData = converter.toIstanbul();
      // The only source in a map is the transformed file, whatever its name
      const hasSingleSource = sourceMap?.sources.length === 1;

      for (const [index, filePath] of Object.keys(coverageData).entries()) {
        const source =
          sourceMap?.sourcesContent?.[index] ??
          (hasSingleSource || filePath === url
            ? transform?.originalCode
            : undefined);

        if (source != null && !fs.existsSync(filePath)) {
          sourcesNotOnDisk.set(filePath, source);
        }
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
        this._groupV8Scripts().map(script =>
          this._convertV8Script(script, sourcesNotOnDisk),
        ),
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

    const map = await this._sourceMapStore.transformCoverage(this._coverageMap);
    const reportContext = istanbulReport.createContext({
      coverageMap: map,
      dir: this._globalConfig.coverageDirectory,
      sourceFinder: this._sourceMapStore.sourceFinder,
      watermarks: getWatermarks(this._globalConfig),
    });

    return {map, reportContext};
  }
}
