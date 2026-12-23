/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest
  .mock('istanbul-lib-source-maps')
  .mock('istanbul-lib-report', () => ({
    ...jest.requireActual('istanbul-lib-report'),
    createContext: jest.fn(),
    summarizers: {pkg: jest.fn(() => ({visit: jest.fn()}))},
  }))
  .mock('istanbul-reports', () => ({
    ...jest.createMockFromModule('istanbul-reports'),
    create: jest.fn(() => ({execute: jest.fn()})),
  }));

let libCoverage;
let libSourceMaps;
let CoverageReporter;
let istanbulReports;

import * as os from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';

const relativeFixtureDir = path
  .relative(process.cwd(), path.join(__dirname, '__fixtures__'))
  .split(path.sep)
  .join('/');

function fixturePath(relativePath) {
  return `./${relativeFixtureDir}/${relativePath}`;
}

beforeEach(() => {
  CoverageReporter = require('../CoverageReporter').default;
  libCoverage = require('istanbul-lib-coverage');
  libSourceMaps = require('istanbul-lib-source-maps');
  istanbulReports = require('istanbul-reports');
});

describe('getCoverageMap', () => {
  const url = path.resolve('module.js');
  const code = 'function uncovered() {\n  return 1;\n}\n';
  let directory;

  beforeEach(() => {
    // Other tests replace functions on the shared `istanbul-lib-coverage`.
    jest.resetModules();
    CoverageReporter = require('../CoverageReporter').default;
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-reporter-'));
  });

  afterEach(() => {
    fs.rmSync(directory, {force: true, recursive: true});
  });

  test.each([
    ['first', ['with.map', 'missing.map']],
    ['last', ['missing.map', 'with.map']],
  ])(
    'uses the source map if only the %s project has one for the same code',
    async (_, sourceMapNames) => {
      fs.writeFileSync(
        path.join(directory, 'with.map'),
        JSON.stringify({
          // Every line comes from two lines further down
          mappings: 'AAEA,sBAAsB;AACtB,WAAW;AACX,CAAC',
          names: [],
          sources: ['module.js'],
          sourcesContent: [`// one\n// two\n${code}`],
          version: 3,
        }),
      );

      const testReporter = new CoverageReporter(
        {collectCoverage: true, coverageProvider: 'v8'},
        {},
      );
      for (const sourceMapName of sourceMapNames) {
        testReporter.onTestResult(
          {},
          {
            v8Coverage: [
              {
                codeTransformResult: {
                  code,
                  originalCode: `// one\n// two\n${code}`,
                  sourceMapPath: path.join(directory, sourceMapName),
                },
                result: {
                  functions: [
                    {
                      functionName: 'uncovered',
                      isBlockCoverage: false,
                      ranges: [
                        {count: 0, endOffset: code.length - 1, startOffset: 0},
                      ],
                    },
                  ],
                  scriptId: '1',
                  url,
                },
              },
            ],
          },
        );
      }

      const coverageMap = await testReporter.getCoverageMap(new Set());

      expect(coverageMap.fileCoverageFor(url).getUncoveredLines()).toEqual([
        '3',
        '4',
        '5',
      ]);
    },
  );
});

describe('onRunComplete', () => {
  let mockAggResults;

  beforeEach(() => {
    mockAggResults = {
      numFailedTestSuites: 0,
      numFailedTests: 0,
      numPassedTestSuites: 1,
      numPassedTests: 1,
      numPendingTests: 0,
      numRuntimeErrorTestSuites: 0,
      numTotalTestSuites: 1,
      numTotalTests: 1,
      startTime: 0,
      success: true,
      testFilePath: 'foo',
      testResults: [],
    };

    libCoverage.createCoverageMap = jest.fn(() => {
      const covSummary = {
        branches: {covered: 0, pct: 0, skipped: 0, total: 0},
        functions: {covered: 0, pct: 0, skipped: 0, total: 0},
        lines: {covered: 0, pct: 0, skipped: 0, total: 0},
        statements: {covered: 5, pct: 50, skipped: 0, total: 10},
      };
      const fileCoverage = [
        [
          fixturePath('path-test/100pc_coverage_file.js'),
          {statements: {covered: 10, pct: 100, total: 10}},
        ],
        [fixturePath('path-test-files/covered_file_without_threshold.js')],
        [fixturePath('path-test-files/full_path_file.js')],
        [fixturePath('path-test-files/relative_path_file.js')],
        [fixturePath('path-test-files/glob-path/file1.js')],
        [fixturePath('path-test-files/glob-path/file2.js')],
        [
          fixturePath('path-test-files/000pc_coverage_file.js'),
          {statements: {covered: 0, pct: 0, total: 10}},
        ],
        [
          fixturePath('path-test-files/050pc_coverage_file.js'),
          {statements: {covered: 5, pct: 50, total: 10}},
        ],
        [
          fixturePath('path-test-files/100pc_coverage_file.js'),
          {statements: {covered: 10, pct: 100, total: 10}},
        ],
      ].reduce((c, f) => {
        const file = path.resolve(f[0]);
        const override = f[1];
        const obj = {...covSummary, ...override};
        c[file] = libCoverage.createCoverageSummary(obj);
        return c;
      }, {});

      return {
        fileCoverageFor(path) {
          if (fileCoverage[path]) {
            return {
              toSummary() {
                return fileCoverage[path];
              },
            };
          } else {
            return undefined;
          }
        },
        files() {
          return Object.keys(fileCoverage);
        },
      };
    });

    libSourceMaps.createSourceMapStore = jest.fn(() => ({
      transformCoverage(map) {
        return Promise.resolve(map);
      },
    }));
  });

  test('prepares coverage without writing reports and reuses it on completion', async () => {
    const transformCoverage = jest.fn(async map => map);
    libSourceMaps.createSourceMapStore.mockReturnValue({transformCoverage});
    istanbulReports.create.mockClear();

    const testReporter = new CoverageReporter({coverageReporters: ['json']});
    const testContexts = new Set();
    const map = await testReporter.getCoverageMap(testContexts);

    expect(map.files()).toContain(
      path.resolve(__dirname, '__fixtures__/path-test/100pc_coverage_file.js'),
    );
    expect(istanbulReports.create).not.toHaveBeenCalled();

    await testReporter.onRunComplete(testContexts, mockAggResults);

    expect(mockAggResults.coverageMap).toBe(map);
    expect(transformCoverage).toHaveBeenCalledTimes(1);
    expect(istanbulReports.create).toHaveBeenCalledTimes(1);
  });

  test('getLastError() returns an error when threshold is not met for global', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          global: {
            statements: 100,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError().message.split('\n')).toHaveLength(1);
  });

  test('getLastError() returns an error when threshold is not met for file', async () => {
    const covThreshold = {};
    const paths = [
      'global',
      path.resolve(__dirname, '__fixtures__/path-test-files/full_path_file.js'),
      fixturePath('path-test-files/relative_path_file.js'),
      `${relativeFixtureDir}/path-test-files/glob-*/*.js`,
    ];
    for (const path of paths) {
      covThreshold[path] = {statements: 100};
    }

    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: covThreshold,
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError().message.split('\n')).toHaveLength(5);
  });

  test('getLastError() returns `undefined` when threshold is met', async () => {
    const covThreshold = {};
    const paths = [
      'global',
      path.resolve(__dirname, '__fixtures__/path-test-files/full_path_file.js'),
      fixturePath('path-test-files/relative_path_file.js'),
      `${relativeFixtureDir}/path-test-files/glob-*/*.js`,
    ];
    for (const path of paths) {
      covThreshold[path] = {statements: 50};
    }

    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: covThreshold,
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError()).toBeUndefined();
  });

  test('getLastError() returns an error when threshold is not met for non-covered file', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          [`${relativeFixtureDir}/path-test-files/non_covered_file.js`]: {
            statements: 100,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError().message.split('\n')).toHaveLength(1);
  });

  test('getLastError() returns an error when threshold is not met for directory', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          [fixturePath('path-test-files/glob-path/')]: {
            statements: 100,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError().message.split('\n')).toHaveLength(1);
  });

  test('getLastError() returns `undefined` when threshold is met for directory', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          [fixturePath('path-test-files/glob-path/')]: {
            statements: 40,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError()).toBeUndefined();
  });

  test('getLastError() returns an error when there is no coverage data for a threshold', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          './path/doesnt/exist': {
            statements: 40,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError().message.split('\n')).toHaveLength(1);
  });

  test('getLastError() returns undefined when global threshold group is empty because all files are matched by path/glob thresholds', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          [fixturePath('path-test-files/')]: {
            statements: 50,
          },
          [fixturePath('path-test/')]: {
            statements: 100,
          },
          global: {
            // All files matched by path thresholds → globalFiles empty → fallback to coveredFiles
            // Aggregate coverage ~50.5%, so threshold ≤50% passes
            statements: 50,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError()).toBeUndefined();
  });

  test('getLastError() returns error when global threshold group is empty because PATH and GLOB threshold groups have matched all the files but global threshold exceeds aggregate coverage.', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          [fixturePath('path-test-files/')]: {
            statements: 50,
          },
          [fixturePath('path-test/')]: {
            statements: 100,
          },
          global: {
            // All files matched by path thresholds → globalFiles empty → fallback to coveredFiles
            // Aggregate coverage ~50.5% < 100% → error
            statements: 100,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError()).toBeDefined();
  });

  test('getLastError() returns undefined when file and directory path threshold groups overlap', async () => {
    const covThreshold = {};
    for (const path of [
      fixturePath('path-test-files/'),
      fixturePath('path-test-files/covered_file_without_threshold.js'),
      fixturePath('path-test-files/full_path_file.js'),
      fixturePath('path-test-files/relative_path_file.js'),
      fixturePath('path-test-files/glob-path/file1.js'),
      fixturePath('path-test-files/glob-path/file2.js'),
      fixturePath('path-test-files/*.js'),
    ]) {
      covThreshold[path] = {
        statements: 0,
      };
    }

    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: covThreshold,
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError()).toBeUndefined();
  });

  test('global threshold excludes files matched by path/glob thresholds from overall coverage', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          [fixturePath('path-test-files/100pc_coverage_file.js')]: {
            statements: 100,
          },
          [fixturePath('path-test/100pc_coverage_file.js')]: {
            statements: 100,
          },
          global: {
            statements: 50,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();
    // The 100% files matched by path thresholds are subtracted from the global
    // bucket, dropping the aggregate below 50%.
    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError().message.split('\n')).toHaveLength(1);
  });

  test('files are matched by all matching threshold groups', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageThreshold: {
          [fixturePath('path-test-files/')]: {
            statements: 50,
          },
          [fixturePath('path-test-files/050pc_coverage_file.js')]: {
            statements: 50,
          },
          [fixturePath('path-test-files/100pc_coverage_*.js')]: {
            statements: 100,
          },
          [fixturePath('path-test-files/100pc_coverage_file.js')]: {
            statements: 100,
          },
        },
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(testReporter.getLastError()).toBeUndefined();
  });

  test('passes custom options when creating reporters', async () => {
    const testReporter = new CoverageReporter({
      coverageReporters: ['json', ['lcov', {maxCols: 10, projectRoot: './'}]],
    });
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), {}, mockAggResults);

    expect(istanbulReports.create).toHaveBeenCalledWith('json', {
      maxCols:
        process.stdout.columns ||
        Number.parseInt(process.env.COLUMNS || '', 10) ||
        ((process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true') &&
        !process.env.JEST_WORKER_ID
          ? 80
          : Number.POSITIVE_INFINITY),
    });
    expect(istanbulReports.create).toHaveBeenCalledWith('lcov', {
      maxCols: 10,
      projectRoot: './',
    });
    expect(testReporter.getLastError()).toBeUndefined();
  });

  describe('maxCols fallback logic in CI', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      jest.resetModules();
      process.env = {...originalEnv};
      delete process.env.COLUMNS;
    });

    afterEach(() => {
      process.env = originalEnv;
    });

    test('falls back to 80 in CI without JEST_WORKER_ID', async () => {
      process.env.CI = 'true';
      delete process.env.JEST_WORKER_ID;

      const testReporter = new CoverageReporter({
        coverageReporters: ['json'],
      });
      testReporter.log = jest.fn();

      await testReporter.onRunComplete(new Set(), {}, mockAggResults);

      expect(istanbulReports.create).toHaveBeenCalledWith('json', {
        maxCols: process.stdout.columns || 80,
      });
    });

    test('falls back to Infinity in CI with JEST_WORKER_ID', async () => {
      process.env.CI = 'true';
      process.env.JEST_WORKER_ID = '1';

      const testReporter = new CoverageReporter({
        coverageReporters: ['json'],
      });
      testReporter.log = jest.fn();

      await testReporter.onRunComplete(new Set(), {}, mockAggResults);

      expect(istanbulReports.create).toHaveBeenCalledWith('json', {
        maxCols: process.stdout.columns || Number.POSITIVE_INFINITY,
      });
    });
  });
});
