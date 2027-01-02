/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

let mockIsInteractive = false;

jest
  .mock('jest-util', () => ({
    ...jest.requireActual('jest-util'),
    get isInteractive() {
      return mockIsInteractive;
    },
  }))
  .mock('istanbul-lib-source-maps')
  .mock('istanbul-lib-report', () => ({
    ...jest.requireActual('istanbul-lib-report'),
    createContext: jest.fn(),
    summarizers: {pkg: jest.fn(() => ({visit: jest.fn()}))},
  }))
  .mock('istanbul-reports', () => ({
    ...jest.createMockFromModule('istanbul-reports'),
    create: jest.fn(() => ({execute: jest.fn()})),
  }))
  .mock('../CoverageWorker', () => ({
    worker: jest.fn(),
  }))
  .mock('jest-worker', () => ({
    Worker: jest.fn(() => ({
      end: jest.fn(),
      worker: jest.fn(async () => null),
    })),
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

  describe("under Yarn Plug'n'Play", () => {
    const rootDir = path.dirname(url);
    const [virtualPath, otherVirtualPath] = ['abc123', 'def456'].map(hash =>
      path.join(
        rootDir,
        '.yarn',
        '__virtual__',
        `module-virtual-${hash}`,
        '1',
        'module.js',
      ),
    );
    const source = 'module.exports = 1;';
    const sourceMap = {
      mappings: 'AAAA,mBAAmB',
      names: [],
      sources: [virtualPath],
      sourcesContent: [source],
      version: 3,
    };
    const resolveVirtual = jest.fn(filePath =>
      [virtualPath, otherVirtualPath].includes(filePath) ? url : null,
    );
    const findPnpApi = jest.fn(lookupPath => {
      if (lookupPath === path.dirname(rootDir)) {
        return null;
      }
      if (lookupPath !== rootDir) {
        throw new Error(
          `${lookupPath} is controlled by multiple pnpapi instances`,
        );
      }
      return {resolveVirtual};
    });

    const originalPnpVersion = Object.getOwnPropertyDescriptor(
      process.versions,
      'pnp',
    );

    beforeEach(() => {
      Object.defineProperty(process.versions, 'pnp', {
        configurable: true,
        value: '3',
      });
      jest.doMock('node:module', () => ({
        ...jest.requireActual('node:module'),
        findPnpApi,
      }));
      jest.resetModules();
      CoverageReporter = require('../CoverageReporter').default;
      const {createSourceMapStore} = require('istanbul-lib-source-maps');
      createSourceMapStore.mockImplementation(
        jest.requireActual('istanbul-lib-source-maps').createSourceMapStore,
      );
      findPnpApi.mockClear();
      resolveVirtual.mockClear();
    });

    afterEach(() => {
      if (originalPnpVersion) {
        Object.defineProperty(process.versions, 'pnp', originalPnpVersion);
      } else {
        delete process.versions.pnp;
      }
      jest.dontMock('node:module');
    });

    function reportFile(
      testReporter,
      coverageProvider,
      filePath,
      hits,
      sourceMapPath,
    ) {
      if (coverageProvider === 'babel') {
        const fileCoverage = {
          b: {},
          branchMap: {},
          f: {},
          fnMap: {},
          ...(sourceMapPath && {inputSourceMap: sourceMap}),
          path: filePath,
          s: {0: hits},
          statementMap: {
            0: {
              end: {column: source.length, line: 1},
              start: {column: 0, line: 1},
            },
          },
        };
        const coverage = {[filePath]: fileCoverage};
        testReporter.onTestResult({}, {coverage});
        expect(Object.keys(coverage)).toEqual([filePath]);
        expect(fileCoverage.path).toBe(filePath);
        expect(fileCoverage.s).toEqual({0: hits});
      } else {
        testReporter.onTestResult(
          {},
          {
            v8Coverage: [
              {
                codeTransformResult: {
                  code: source,
                  originalCode: source,
                  sourceMapPath,
                },
                result: {
                  functions: [
                    {
                      functionName: '',
                      isBlockCoverage: true,
                      ranges: [
                        {
                          count: hits,
                          endOffset: source.length,
                          startOffset: 0,
                        },
                      ],
                    },
                  ],
                  scriptId: '1',
                  url: filePath,
                },
              },
            ],
          },
        );
      }
    }

    test.each([
      ['babel', false, true],
      ['babel', true, true],
      ['babel', false, false],
      ['v8', false, true],
      ['v8', true, true],
      ['v8', false, false],
    ])(
      'reports %s coverage under the real path (source map: %s, real path loaded: %s)',
      async (coverageProvider, useSourceMap, loadRealPath) => {
        const {worker} = require('../CoverageWorker');
        const testReporter = new CoverageReporter(
          {coverageProvider, maxWorkers: 1, rootDir},
          {},
        );
        const sourceMapPath = useSourceMap
          ? path.join(directory, 'virtual.map')
          : undefined;
        if (sourceMapPath) {
          fs.writeFileSync(sourceMapPath, JSON.stringify(sourceMap));
        }

        const files = [
          [useSourceMap ? path.resolve('compiled.js') : virtualPath, 2],
        ];
        if (loadRealPath) {
          files.push([url, 1]);
        }

        for (const [filePath, hits] of files) {
          reportFile(
            testReporter,
            coverageProvider,
            filePath,
            hits,
            filePath === url ? undefined : sourceMapPath,
          );
        }
        const coverageMap = await testReporter.getCoverageMap(
          new Set([
            {
              config: {
                collectCoverageFrom: ['*.js'],
                rootDir,
              },
              hasteFS: {matchFilesWithGlob: () => [url]},
            },
          ]),
        );

        expect(worker).not.toHaveBeenCalled();
        expect(coverageMap.files()).toEqual([url]);
        expect(coverageMap.fileCoverageFor(url).s).toEqual({
          0: loadRealPath ? 3 : 2,
        });
        if (!useSourceMap) {
          return;
        }
        const {createContext} = require('istanbul-lib-report');
        const {sourceFinder} = createContext.mock.lastCall[0];
        expect(sourceFinder(url)).toBe(source);
      },
    );

    test.each(['babel', 'v8'])(
      'merges %s coverage from two virtual paths and the real path',
      async coverageProvider => {
        const reporter = new CoverageReporter({coverageProvider, rootDir}, {});
        reportFile(reporter, coverageProvider, virtualPath, 2);
        reportFile(reporter, coverageProvider, otherVirtualPath, 3);
        reportFile(reporter, coverageProvider, url, 1);

        const map = await reporter.getCoverageMap(new Set());
        expect(map.files()).toEqual([url]);
        expect(map.fileCoverageFor(url).s).toEqual({0: 6});
      },
    );

    test('reports a V8 file without executable code under the real path', async () => {
      const sourceMapPath = path.join(directory, 'types.map');
      fs.writeFileSync(
        sourceMapPath,
        JSON.stringify({
          ...sourceMap,
          mappings: '',
          sourcesContent: ['export type A = string;'],
        }),
      );
      const reporter = new CoverageReporter(
        {coverageProvider: 'v8', rootDir},
        {},
      );
      const code = 'export {};';
      reporter.onTestResult(
        {},
        {
          v8Coverage: [
            {
              codeTransformResult: {
                code,
                originalCode: 'export type A = string;',
                sourceMapPath,
              },
              result: {
                functions: [
                  {
                    functionName: '',
                    isBlockCoverage: true,
                    ranges: [
                      {count: 1, endOffset: code.length, startOffset: 0},
                    ],
                  },
                ],
                scriptId: '1',
                url: path.resolve('compiled.js'),
              },
            },
          ],
        },
      );

      const map = await reporter.getCoverageMap(new Set());
      expect(map.files()).toEqual([url]);
      expect(map.fileCoverageFor(url).s).toEqual({});
    });

    test('resolves a shared V8 file once across test results', async () => {
      const reporter = new CoverageReporter(
        {coverageProvider: 'v8', rootDir},
        {},
      );
      reportFile(reporter, 'v8', virtualPath, 1);
      reportFile(reporter, 'v8', virtualPath, 2);

      const map = await reporter.getCoverageMap(new Set());
      expect(map.files()).toEqual([url]);
      expect(map.fileCoverageFor(url).s).toEqual({0: 3});
      expect(findPnpApi.mock.calls).toEqual([[rootDir]]);
      expect(
        resolveVirtual.mock.calls.filter(([file]) => file === virtualPath),
      ).toEqual([[virtualPath]]);
    });

    test('finds the PnP API from the working directory when rootDir is above the project', async () => {
      const parentDir = path.dirname(rootDir);
      const reporter = new CoverageReporter(
        {coverageProvider: 'v8', rootDir: parentDir},
        {},
      );
      reportFile(reporter, 'v8', virtualPath, 1);

      const map = await reporter.getCoverageMap(new Set());
      expect(map.files()).toEqual([url]);
      expect(findPnpApi.mock.calls).toEqual([[parentDir], [rootDir]]);
    });

    test.each([
      ['babel', 1],
      ['babel', 0],
      ['v8', 1],
      ['v8', 0],
    ])(
      'checks a real-path threshold for %s coverage (virtual hits: %s)',
      async (coverageProvider, virtualHits) => {
        const reporter = new CoverageReporter(
          {
            coverageProvider,
            coverageThreshold: {[url]: {statements: 100}},
            rootDir,
          },
          {},
        );
        reporter.log = jest.fn();
        reportFile(reporter, coverageProvider, url, 0);
        reportFile(reporter, coverageProvider, virtualPath, virtualHits);

        await reporter.onRunComplete(new Set(), {});
        if (virtualHits > 0) {
          expect(reporter.getLastError()).toBeUndefined();
        } else {
          expect(reporter.getLastError()?.message).toBe(
            `Jest: Coverage for statements (0%) does not meet "${url}" threshold (100%)`,
          );
        }
      },
    );
  });

  test('adds up the Babel coverage that test files report for one file', async () => {
    const {classes} = require('istanbul-lib-coverage');
    const {createSourceMapStore} = require('istanbul-lib-source-maps');
    createSourceMapStore.mockReturnValue({
      transformCoverage: async coverageMap => coverageMap,
    });
    const istanbulMerge = jest.spyOn(classes.FileCoverage.prototype, 'merge');
    const location = {end: {column: 9, line: 1}, start: {column: 0, line: 1}};
    const testReporter = new CoverageReporter(
      {collectCoverage: true, coverageProvider: 'babel'},
      {},
    );

    for (const hits of [1, 2]) {
      testReporter.onTestResult(
        {},
        {
          coverage: {
            [url]: {
              b: {},
              branchMap: {},
              f: {},
              fnMap: {},
              hash: 'same',
              path: url,
              s: {0: hits},
              statementMap: {0: location},
            },
          },
        },
      );
    }
    const coverageMap = await testReporter.getCoverageMap(new Set());

    expect(coverageMap.fileCoverageFor(url).s).toEqual({0: 3});
    expect(istanbulMerge).not.toHaveBeenCalled();
  });
});

describe('unstable_getRawCoverage', () => {
  const url = path.resolve('module.js');
  const code = `${'x'.repeat(100)}\n`;
  const getResult = (...counts) => ({
    codeTransformResult: {code, originalCode: code, sourceMapPath: null},
    result: {
      functions: [
        {
          functionName: 'branches',
          isBlockCoverage: true,
          ranges: [
            {count: 1, endOffset: 90, startOffset: 0},
            ...counts.map((count, index) => ({
              count,
              endOffset: index * 20 + 30,
              startOffset: index * 20 + 10,
            })),
          ],
        },
      ],
      scriptId: '1',
      url,
    },
  });
  const createReporter = () =>
    new CoverageReporter({collectCoverage: true, coverageProvider: 'v8'}, {});
  const collect = results => {
    const reporter = createReporter();
    for (const result of results) {
      reporter.onTestResult({}, {v8Coverage: [result]});
    }
    return reporter;
  };

  beforeEach(() => {
    jest.resetModules();
    CoverageReporter = require('../CoverageReporter').default;
  });

  test('gives the coverage of a full run when it is added to another reporter', async () => {
    // The first two add up to equal counts in neighbouring blocks
    const results = [
      getResult(1, 0),
      getResult(0, 1),
      getResult(0, 1),
      getResult(0, 1),
    ];
    const expected = await collect(results).getCoverageMap(new Set());

    const mergingReporter = createReporter();
    for (const shard of [results.slice(0, 2), results.slice(2)]) {
      for (const coverage of collect(shard).unstable_getRawCoverage()) {
        mergingReporter.unstable_addRawCoverage(
          JSON.parse(JSON.stringify(coverage)),
        );
      }
    }
    const merged = await mergingReporter.getCoverageMap(new Set());

    expect(merged.toJSON()).toEqual(expected.toJSON());
  });

  test('contains equal coverage of a script once', () => {
    const [coverage, ...others] = collect([
      getResult(1),
      getResult(0),
      getResult(1),
    ]).unstable_getRawCoverage();

    expect(others).toEqual([]);
    expect(coverage.results.map(({count}) => count)).toEqual([2, 1]);
  });

  test('contains no source map of transformed code twice, and gives the same report', async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'jest-raw-coverage-'),
    );
    const sourceMapPath = path.join(directory, 'module.js.map');
    const inlineMap = 'data:application/json;base64,e30=';
    fs.writeFileSync(
      sourceMapPath,
      JSON.stringify({
        mappings: 'AAAA',
        names: [],
        sources: ['module.js'],
        sourcesContent: [code],
        version: 3,
      }),
    );
    const results = [getResult(1, 0), getResult(0, 1)].map(({result}) => ({
      codeTransformResult: {
        code: `${code}//# sourceMappingURL=${inlineMap}`,
        originalCode: code,
        sourceMapPath,
      },
      result,
    }));
    const expected = await collect(results).getCoverageMap(new Set());
    const saved = results.flatMap(result =>
      JSON.parse(
        JSON.stringify([...collect([result]).unstable_getRawCoverage()]),
      ),
    );
    fs.rmSync(directory, {recursive: true});

    const mergingReporter = createReporter();
    for (const coverage of saved) {
      mergingReporter.unstable_addRawCoverage(coverage);
    }
    const merged = await mergingReporter.getCoverageMap(new Set());

    expect(merged.toJSON()).toEqual(expected.toJSON());
    expect(saved[0].transform.code).not.toContain(inlineMap);
    expect(saved[0].transform).toHaveProperty('sourceMap.mappings', 'AAAA');
    expect(saved[0].transform).not.toHaveProperty('originalCode');
  });

  test('cannot be read or added after the coverage map was created', async () => {
    const reporter = collect([getResult(1)]);
    const [coverage] = reporter.unstable_getRawCoverage();
    const mergingReporter = createReporter();
    mergingReporter.unstable_addRawCoverage(coverage);
    await mergingReporter.getCoverageMap(new Set());

    const message = 'before the coverage map is created';
    expect(() => [...mergingReporter.unstable_getRawCoverage()]).toThrow(
      message,
    );
    expect(() => mergingReporter.unstable_addRawCoverage(coverage)).toThrow(
      message,
    );
  });

  test('cannot be combined with the coverage of test results', () => {
    const testResult = {v8Coverage: [getResult(1)]};
    const collecting = collect([getResult(1)]);
    const [coverage] = collecting.unstable_getRawCoverage();
    const loading = createReporter();
    loading.unstable_addRawCoverage(coverage);

    const message = 'cannot combine raw coverage';
    expect(() => collecting.unstable_addRawCoverage(coverage)).toThrow(message);
    expect(() => loading.onTestResult({}, testResult)).toThrow(message);
    expect(() => loading.onTestResult({}, {})).not.toThrow();
  });

  test('stays the same when it is read from the reporter it was added to', () => {
    const {result} = getResult(1);
    const items = [
      {kind: 'unreadable', url: path.resolve('broken.js')},
      {
        kind: 'v8',
        results: [{count: 2, functions: JSON.stringify(result.functions)}],
        source: code,
        url: path.resolve('not-on-this-machine.js'),
      },
      {
        ...collect([getResult(1)])
          .unstable_getRawCoverage()
          .next().value,
      },
    ];
    const reporter = createReporter();
    for (const item of items) {
      reporter.unstable_addRawCoverage(item);
    }

    expect([...reporter.unstable_getRawCoverage()]).toEqual(items);
  });

  test('of V8 cannot be added to a reporter for Babel', () => {
    const [coverage] = collect([getResult(1)]).unstable_getRawCoverage();
    const reporter = new CoverageReporter(
      {collectCoverage: true, coverageProvider: 'babel'},
      {},
    );

    expect(() => reporter.unstable_addRawCoverage(coverage)).toThrow(
      "`coverageProvider: 'v8'`",
    );
    expect(() => reporter.onTestResult({}, {coverage: {}})).not.toThrow();
  });

  test('of Babel adds up, and leaves the reporter it is from unchanged', () => {
    const range = {end: {column: 5, line: 1}, start: {column: 0, line: 1}};
    const getCoverage = count => ({
      [url]: {
        b: {},
        branchMap: {},
        f: {},
        fnMap: {},
        path: url,
        s: {0: count},
        statementMap: {0: range},
      },
    });
    const createBabelReporter = () =>
      new CoverageReporter(
        {collectCoverage: true, coverageProvider: 'babel'},
        {},
      );
    const reporters = [1, 5].map(count => {
      const reporter = createBabelReporter();
      reporter.onTestResult({}, {coverage: getCoverage(count)});
      return reporter;
    });

    const mergingReporter = createBabelReporter();
    for (const reporter of reporters) {
      for (const coverage of reporter.unstable_getRawCoverage()) {
        mergingReporter.unstable_addRawCoverage(coverage);
      }
    }

    const getHits = reporter =>
      Array.from(reporter.unstable_getRawCoverage(), ({data}) => data.s);
    expect(getHits(mergingReporter)).toEqual([{0: 6}]);
    expect(reporters.map(getHits)).toEqual([[{0: 1}], [{0: 5}]]);
  });

  test('keeps the code of a script that Jest did not transform', async () => {
    const file = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'jest-raw-coverage-')),
      'generated.js',
    );
    fs.writeFileSync(file, code);
    const {result} = getResult(1);
    const saved = [
      ...collect([{result: {...result, url: file}}]).unstable_getRawCoverage(),
    ];
    fs.rmSync(path.dirname(file), {recursive: true});

    expect(saved).toEqual([expect.objectContaining({source: code})]);
    expect(saved[0]).not.toHaveProperty('transform');

    const reporter = createReporter();
    reporter.unstable_addRawCoverage(saved[0]);
    const map = await reporter.getCoverageMap(new Set());
    expect(map.files()).toEqual([file]);
  });

  test('keeps the external source map of a script that Jest did not transform', async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'jest-raw-coverage-'),
    );
    const file = path.join(directory, 'dist', 'module.js');
    const original = path.join(directory, 'src', 'module.ts');
    for (const [name, content] of [
      [file, `${code}//# sourceMappingURL=module.js.map`],
      [original, code],
      [
        `${file}.map`,
        JSON.stringify({
          mappings: 'AAAA',
          names: [],
          sources: ['../src/module.ts'],
          version: 3,
        }),
      ],
    ]) {
      fs.mkdirSync(path.dirname(name), {recursive: true});
      fs.writeFileSync(name, content);
    }
    const {result} = getResult(1);
    const reporter = collect([{result: {...result, url: file}}]);
    const saved = [...reporter.unstable_getRawCoverage()];
    const expected = await reporter.getCoverageMap(new Set());
    fs.rmSync(directory, {recursive: true});

    const mergingReporter = createReporter();
    mergingReporter.unstable_addRawCoverage(
      JSON.parse(JSON.stringify(saved[0])),
    );
    const merged = await mergingReporter.getCoverageMap(new Set());

    expect(expected.files()).toEqual([original]);
    expect(merged.toJSON()).toEqual(expected.toJSON());
  });

  test('gives only the path of a script with a broken source map', async () => {
    const {codeTransformResult, result} = getResult(1);
    const broken = {
      codeTransformResult: {...codeTransformResult, sourceMapPath: __filename},
      result: {...result, url: path.resolve('broken.js')},
    };

    const saved = [
      ...collect([broken, getResult(1)]).unstable_getRawCoverage(),
    ];

    expect(saved).toEqual([
      {kind: 'unreadable', url: broken.result.url},
      expect.objectContaining({kind: 'v8', url}),
    ]);

    // It was tested, so it is not added as an untested file either
    const reporter = createReporter();
    reporter.unstable_addRawCoverage(saved[0]);
    const map = await reporter.getCoverageMap(
      new Set([
        {
          config: {collectCoverageFrom: ['broken.js']},
          hasteFS: {matchFilesWithGlob: () => [broken.result.url]},
        },
      ]),
    );
    expect(map.files()).toEqual([]);
  });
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

      const data = {};
      return {
        addFileCoverage: jest.fn(cov => {
          data[cov.path] = cov;
          fileCoverage[cov.path] = cov;
        }),
        data,
        fileCoverageFor(path) {
          if (fileCoverage[path]) {
            return {
              toSummary() {
                return fileCoverage[path].toSummary
                  ? fileCoverage[path].toSummary()
                  : fileCoverage[path];
              },
            };
          }
          return undefined;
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

  test('counts path-test-files toward global coverage instead of path-test', async () => {
    const testReporter = new CoverageReporter({
      collectCoverage: true,
      coverageThreshold: {
        [fixturePath('path-test')]: {statements: 100},
        // The siblings cover 40/80 statements, or 50/90 with path-test.
        global: {statements: 55},
      },
    });
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), mockAggResults);

    expect(testReporter.getLastError()?.message).toBe(
      'Jest: Coverage for statements (50%) does not meet "global" threshold (55%)',
    );
  });

  test('reports missing coverage when only a longer filename matches', async () => {
    const threshold = fixturePath('path-test/100pc_coverage_file');
    const testReporter = new CoverageReporter({
      collectCoverage: true,
      coverageThreshold: {[threshold]: {statements: 100}},
    });
    testReporter.log = jest.fn();

    await testReporter.onRunComplete(new Set(), mockAggResults);

    expect(testReporter.getLastError()?.message).toBe(
      `Jest: Coverage data for ${threshold} was not found.`,
    );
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
          : Infinity),
    });
    expect(istanbulReports.create).toHaveBeenCalledWith('lcov', {
      maxCols: 10,
      projectRoot: './',
    });
    expect(testReporter.getLastError()).toBeUndefined();
  });

  test('falls back to `text-summary` without changing the config', async () => {
    istanbulReports.create.mockClear();
    const globalConfig = {coverageReporters: []};
    const testReporter = new CoverageReporter(globalConfig);

    await testReporter.onRunComplete(new Set(), mockAggResults);

    expect(istanbulReports.create).toHaveBeenCalledTimes(1);
    expect(istanbulReports.create).toHaveBeenCalledWith(
      'text-summary',
      expect.anything(),
    );
    expect(globalConfig).toEqual({coverageReporters: []});
  });

  test('collects untested files from project-level collectCoverageFrom', async () => {
    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageReporters: ['json'],
      },
      {
        maxWorkers: 2,
      },
    );
    testReporter.log = jest.fn();

    // Each project carries its own collectCoverageFrom/rootDir, and the global
    // config has neither, so every project must be globbed on its own terms.
    const makeContext = (rootDir, glob) => ({
      config: {
        collectCoverageFrom: [glob],
        rootDir,
      },
      hasteFS: {matchFilesWithGlob: jest.fn(() => [])},
    });

    const first = makeContext('/path/to/project-a', '**/*.js');
    const second = makeContext('/path/to/project-b', '**/*.ts');

    await testReporter.onRunComplete(new Set([first, second]), mockAggResults);

    expect(first.hasteFS.matchFilesWithGlob).toHaveBeenCalledWith(
      ['**/*.js'],
      '/path/to/project-a',
    );
    expect(second.hasteFS.matchFilesWithGlob).toHaveBeenCalledWith(
      ['**/*.ts'],
      '/path/to/project-b',
    );
  });

  describe('workers for untested files', () => {
    const files = ['a.js', 'b.js', 'c.js'].map(name => path.resolve('/', name));

    async function run({candidates = files, maxWorkers, setUp}) {
      const {Worker} = require('jest-worker');
      Worker.mockClear();
      const testReporter = new CoverageReporter(
        {collectCoverage: true, coverageReporters: [], maxWorkers},
        {},
      );
      testReporter.log = jest.fn();
      setUp?.(testReporter);
      await testReporter.onRunComplete(
        new Set([
          {
            config: {collectCoverageFrom: ['*.js'], rootDir: path.resolve('/')},
            hasteFS: {matchFilesWithGlob: () => candidates},
          },
        ]),
        mockAggResults,
      );
      return Worker;
    }

    const cover = (testReporter, covered) => {
      testReporter._coverageMap.data = Object.fromEntries(
        covered.map(file => [file, {}]),
      );
    };

    test('starts none when every file has Babel coverage', async () => {
      const Worker = await run({
        maxWorkers: 8,
        setUp: testReporter => cover(testReporter, files),
      });

      expect(Worker).not.toHaveBeenCalled();
    });

    test('starts none when every file has V8 coverage', async () => {
      const Worker = await run({
        maxWorkers: 8,
        setUp: testReporter => {
          testReporter.onTestResult(
            {},
            {
              v8Coverage: files.map(url => ({
                codeTransformResult: undefined,
                result: {functions: [], scriptId: '1', url},
              })),
            },
          );
        },
      });

      expect(Worker).not.toHaveBeenCalled();
    });

    test('starts no more than there are untested files', async () => {
      const Worker = await run({
        maxWorkers: 8,
        setUp: testReporter => cover(testReporter, [files[0]]),
      });

      expect(Worker).toHaveBeenCalledTimes(1);
      expect(Worker.mock.calls[0][1].numWorkers).toBe(2);
      const {worker} = Worker.mock.results[0].value;
      expect(worker.mock.calls.map(([data]) => data.path)).toEqual([
        files[1],
        files[2],
      ]);
    });

    test.each([
      ['shows a message', 'some files are untested', 1, 1],
      ['shows no message', 'every file has coverage', files.length, 0],
    ])('%s when %s', async (_, __, coveredCount, messageCount) => {
      const write = jest.spyOn(process.stderr, 'write').mockReturnValue(true);
      mockIsInteractive = true;
      let messages;
      try {
        await run({
          maxWorkers: 8,
          setUp: testReporter =>
            cover(testReporter, files.slice(0, coveredCount)),
        });
        messages = write.mock.calls.filter(([text]) =>
          text.includes('Running coverage on untested files...'),
        );
      } finally {
        mockIsInteractive = false;
        write.mockRestore();
      }

      expect(messages).toHaveLength(messageCount);
    });

    test('does not go through V8 results when there are no candidates', async () => {
      const keys = jest.fn(() => []);
      await run({
        candidates: [],
        maxWorkers: 8,
        setUp: testReporter => {
          testReporter._v8ScriptsByUrl = {keys};
          testReporter._getCoverageResult = () => ({map: {}});
        },
      });

      expect(keys).not.toHaveBeenCalled();
    });

    // Guards against using only the number of untested files.
    test('starts no more than `maxWorkers`', async () => {
      const Worker = await run({maxWorkers: 2});

      expect(Worker.mock.calls[0][1].numWorkers).toBe(2);
    });
  });

  test('getLastError() returns an error when coverage cannot be collected from a file', async () => {
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const error = new SyntaxError('Unexpected token');
    const {worker} = require('../CoverageWorker');
    worker.mockClear();
    worker.mockRejectedValueOnce(error);
    const testReporter = new CoverageReporter(
      {collectCoverage: true, coverageReporters: [], maxWorkers: 1},
      {},
    );
    testReporter.log = jest.fn();
    const context = {
      config: {collectCoverageFrom: ['**/*.js']},
      hasteFS: {matchFilesWithGlob: () => ['/broken.js']},
    };

    await testReporter.onRunComplete(new Set([context]), {
      ...mockAggResults,
      coverageMap: libCoverage.createCoverageMap({}),
    });

    expect(testReporter.getLastError()).toMatchObject({
      cause: error,
      message: 'Failed to collect coverage from /broken.js',
    });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('ERROR: Unexpected token'),
    );
    consoleError.mockRestore();
    worker.mockClear();
  });

  test.each([null, undefined])(
    'getLastError() returns an error when a transformer throws %p',
    async thrown => {
      const consoleError = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      const {worker} = require('../CoverageWorker');
      worker.mockRejectedValueOnce(thrown);
      const testReporter = new CoverageReporter(
        {collectCoverage: true, coverageReporters: [], maxWorkers: 1},
        {},
      );
      testReporter.log = jest.fn();
      const context = {
        config: {collectCoverageFrom: ['**/*.js']},
        hasteFS: {matchFilesWithGlob: () => ['/broken.js']},
      };

      await testReporter.onRunComplete(new Set([context]), {
        ...mockAggResults,
        coverageMap: libCoverage.createCoverageMap({}),
      });

      expect(testReporter.getLastError()).toMatchObject({
        cause: new Error(`${thrown} was thrown`),
        message: 'Failed to collect coverage from /broken.js',
      });
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining(`ERROR: ${thrown} was thrown`),
      );
      consoleError.mockRestore();
      worker.mockClear();
    },
  );

  test('getLastError() returns an error when the thrown value cannot be printed', async () => {
    const {worker} = require('../CoverageWorker');
    const thrown = {message: Object.create(null)};
    worker.mockRejectedValueOnce(thrown);
    const testReporter = new CoverageReporter(
      {collectCoverage: true, coverageReporters: [], maxWorkers: 1},
      {},
    );
    testReporter.log = jest.fn();
    const context = {
      config: {collectCoverageFrom: ['**/*.js']},
      hasteFS: {matchFilesWithGlob: () => ['/broken.js']},
    };

    await testReporter.onRunComplete(new Set([context]), {
      ...mockAggResults,
      coverageMap: libCoverage.createCoverageMap({}),
    });

    expect(testReporter.getLastError()).toMatchObject({
      message: 'Failed to collect coverage from /broken.js',
    });
    worker.mockClear();
  });

  test('evaluates candidate configs in order until coverage is produced for a shared path', async () => {
    const coverageWorker = require('../CoverageWorker');
    const sharedFile = path.resolve('/path/to/shared-file.js');

    const firstConfig = {
      collectCoverageFrom: ['**/*.js'],
      coveragePathIgnorePatterns: ['shared-file\\.js'],
      rootDir: '/path/to',
    };
    const secondConfig = {
      collectCoverageFrom: ['**/*.js'],
      rootDir: '/path/to',
    };

    coverageWorker.worker.mockImplementation(
      async ({config, path: filePath}) => {
        if (config === firstConfig) {
          // First candidate config is ineligible and produces no coverage
          return null;
        }
        return {
          coverage: {
            path: filePath,
            toSummary: () => ({
              branches: {covered: 0, pct: 0, skipped: 0, total: 0},
              functions: {covered: 0, pct: 0, skipped: 0, total: 0},
              lines: {covered: 1, pct: 100, skipped: 0, total: 1},
              statements: {covered: 1, pct: 100, skipped: 0, total: 1},
            }),
          },
        };
      },
    );

    const testReporter = new CoverageReporter(
      {
        collectCoverage: true,
        coverageReporters: ['json'],
        maxWorkers: 1,
      },
      {},
    );
    testReporter.log = jest.fn();

    const firstContext = {
      config: firstConfig,
      hasteFS: {matchFilesWithGlob: jest.fn(() => [sharedFile])},
    };
    const secondContext = {
      config: secondConfig,
      hasteFS: {matchFilesWithGlob: jest.fn(() => [sharedFile])},
    };

    await testReporter.onRunComplete(
      new Set([firstContext, secondContext]),
      mockAggResults,
    );

    expect(coverageWorker.worker).toHaveBeenCalledTimes(2);
    expect(coverageWorker.worker).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({config: firstConfig, path: sharedFile}),
    );
    expect(coverageWorker.worker).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({config: secondConfig, path: sharedFile}),
    );
    expect(mockAggResults.coverageMap.files()).toContain(sharedFile);
    expect(mockAggResults.coverageMap.data[sharedFile]).toBeDefined();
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
        maxCols: process.stdout.columns || Infinity,
      });
    });
  });
});

describe('V8 coverage grouping', () => {
  let mergeProcessCovs;
  let realMergeProcessCovs;
  let v8toIstanbul;
  let directory;
  let sourceMapPath;

  beforeEach(() => {
    jest.resetModules();
    jest.doMock('@bcoe/v8-coverage', () => {
      const actual = jest.requireActual('@bcoe/v8-coverage');
      return {
        ...actual,
        mergeProcessCovs: jest.fn((...args) =>
          actual.mergeProcessCovs(...args),
        ),
      };
    });

    jest.doMock('v8-to-istanbul', () =>
      jest.fn(() => ({
        applyCoverage: jest.fn(),
        load: jest.fn().mockResolvedValue(undefined),
        toIstanbul: jest.fn(() => ({})),
      })),
    );

    jest.doMock('istanbul-lib-coverage', () => {
      const actual = jest.requireActual('istanbul-lib-coverage');
      return {
        ...actual,
        createCoverageMap: jest.fn(() => ({merge: jest.fn()})),
      };
    });

    jest.doMock('istanbul-lib-report', () => ({
      ...jest.requireActual('istanbul-lib-report'),
      createContext: jest.fn(() => ({})),
    }));

    ({mergeProcessCovs} = require('@bcoe/v8-coverage'));
    ({mergeProcessCovs: realMergeProcessCovs} =
      jest.requireActual('@bcoe/v8-coverage'));
    v8toIstanbul = require('v8-to-istanbul');
    CoverageReporter = require('../CoverageReporter').default;

    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-v8cov-'));
    sourceMapPath = path.join(directory, 'transform.map');
    fs.writeFileSync(
      sourceMapPath,
      JSON.stringify({
        mappings: '',
        names: [],
        sources: ['input.js'],
        version: 3,
      }),
    );
  });

  afterEach(() => {
    fs.rmSync(directory, {force: true, recursive: true});
    jest.dontMock('@bcoe/v8-coverage');
    jest.dontMock('v8-to-istanbul');
    jest.dontMock('istanbul-lib-coverage');
    jest.resetModules();
  });

  function makeResult(url, ranges, transform) {
    return [
      {
        codeTransformResult: transform ?? {
          code: 'transformed',
          originalCode: 'original',
          sourceMapPath,
        },
        result: {
          functions: [{functionName: '', isBlockCoverage: true, ranges}],
          scriptId: '1',
          url,
        },
      },
    ];
  }

  function feedResults(reporter, chunks) {
    for (const chunk of chunks) {
      reporter.onTestResult({}, {v8Coverage: chunk});
    }
  }

  function appliedCoverage() {
    return v8toIstanbul.mock.results.map(
      ({value}) => value.applyCoverage.mock.calls[0][0],
    );
  }

  function singleMerge(chunks, url) {
    return realMergeProcessCovs(
      structuredClone(chunks)
        .flat()
        .filter(({result}) => result.url === url)
        .map(({result}) => ({result: [result]})),
    ).result[0].functions;
  }

  test('keeps each distinct result once and merges once per script at the end', async () => {
    const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
    const chunks = [];

    for (let i = 0; i < 25_000; i++) {
      chunks.push(
        makeResult(`/src/file-${i % 50}.js`, [
          {count: i % 3, endOffset: 100, startOffset: 0},
          {count: 1 + (i % 2), endOffset: 50, startOffset: 10},
        ]),
      );
    }

    feedResults(reporter, chunks);

    // Nothing is merged while results arrive.
    expect(mergeProcessCovs).not.toHaveBeenCalled();

    await reporter._getCoverageResult();

    // One merge per grouped script, however many duplicates were seen, and
    // the result equals merging every chunk in one go.
    expect(mergeProcessCovs).toHaveBeenCalledTimes(50);
    const applied = appliedCoverage();
    expect(applied).toHaveLength(50);

    for (let file = 0; file < 50; file++) {
      expect(applied[file]).toEqual(
        singleMerge(chunks, `/src/file-${file}.js`),
      );
    }
  });

  test('neighbouring blocks merge exactly as in a single merge', async () => {
    const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
    const getRanges = (first, second) => [
      {count: 1, endOffset: 90, startOffset: 0},
      {count: first, endOffset: 30, startOffset: 10},
      {count: second, endOffset: 50, startOffset: 30},
    ];
    const chunks = [
      makeResult('/src/file.js', getRanges(1, 0)),
      makeResult('/src/file.js', getRanges(0, 1)),
      makeResult('/src/file.js', getRanges(0, 1)),
    ];

    feedResults(reporter, chunks);
    await reporter._getCoverageResult();

    const applied = appliedCoverage();
    expect(applied).toHaveLength(1);
    expect(applied[0]).toEqual(singleMerge(chunks, '/src/file.js'));
    // A staged merge would produce a fourth range here.
    expect(applied[0][0].ranges).toHaveLength(3);
  });

  test.each([
    [false, 1],
    [true, 0],
  ])(
    'preserves block coverage classification when identical results are repeated (%s, %i)',
    async (isBlockCoverage, count) => {
      const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
      const url = '/src/file.js';
      const chunk = makeResult(url, [{count, endOffset: 100, startOffset: 0}]);
      chunk[0].result.functions[0].isBlockCoverage = isBlockCoverage;
      const chunks = Array.from({length: 5}, () => structuredClone(chunk));

      feedResults(reporter, chunks);
      await reporter._getCoverageResult();

      expect(mergeProcessCovs).toHaveBeenCalledTimes(1);
      expect(appliedCoverage()).toEqual([singleMerge(chunks, url)]);
      expect(appliedCoverage()[0][0].isBlockCoverage).toBe(!isBlockCoverage);
      // Duplicate counts are represented by two weighted copies, not five.
      expect(mergeProcessCovs.mock.calls[0][0]).toHaveLength(2);
    },
  );

  test('preserves repeated function coverage even when another result has different functions', async () => {
    const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
    const url = '/src/file.js';
    const repeated = makeResult(url, [
      {count: 1, endOffset: 100, startOffset: 0},
    ]);
    repeated[0].result.functions[0].isBlockCoverage = false;
    const chunks = [
      ...Array.from({length: 5}, () => structuredClone(repeated)),
      makeResult(url, [{count: 1, endOffset: 200, startOffset: 100}]),
    ];

    feedResults(reporter, chunks);
    await reporter._getCoverageResult();

    expect(mergeProcessCovs).toHaveBeenCalledTimes(1);
    expect(appliedCoverage()).toEqual([singleMerge(chunks, url)]);
    expect(appliedCoverage()[0][0].isBlockCoverage).toBe(true);
    expect(mergeProcessCovs.mock.calls[0][0]).toHaveLength(3);
  });

  test('prefers the transform with a source map for the same compiled code', async () => {
    const withoutMap = {code: 'transformed', originalCode: 'original'};
    const withMap = {
      code: 'transformed',
      originalCode: 'original',
      sourceMapPath,
    };
    const ranges = [{count: 1, endOffset: 100, startOffset: 0}];

    for (const transforms of [
      [withoutMap, withMap],
      [withMap, withoutMap],
    ]) {
      jest.clearAllMocks();
      const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});

      feedResults(
        reporter,
        transforms.map(transform =>
          makeResult('/src/file.js', ranges, transform),
        ),
      );
      await reporter._getCoverageResult();

      // Same URL and compiled code, so one script, converted with the map.
      expect(v8toIstanbul).toHaveBeenCalledTimes(1);
      expect(v8toIstanbul.mock.calls[0][2]).toEqual(
        expect.objectContaining({
          sourceMap: {
            sourcemap: expect.objectContaining({file: '/src/file.js'}),
          },
        }),
      );
    }
  });

  test('keeps different compiled code for the same URL apart', async () => {
    const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
    const ranges = [{count: 1, endOffset: 100, startOffset: 0}];

    feedResults(reporter, [
      makeResult('/src/file.js', ranges, {
        code: 'transformed',
        originalCode: 'original',
        sourceMapPath,
      }),
      makeResult('/src/file.js', ranges, {
        code: 'transformed differently',
        originalCode: 'original',
        sourceMapPath,
      }),
    ]);
    await reporter._getCoverageResult();

    expect(mergeProcessCovs).toHaveBeenCalledTimes(2);
    expect(appliedCoverage()).toHaveLength(2);
  });
  test('snapshots incoming function coverage without retaining the original result', async () => {
    const reporter = new CoverageReporter({coverageProvider: 'v8'}, {});
    const url = '/src/file.js';
    const chunk = makeResult(url, [{count: 1, endOffset: 100, startOffset: 0}]);
    const expected = singleMerge([chunk], url);
    feedResults(reporter, [chunk]);
    chunk[0].result.functions[0].ranges[0].count = 99;

    await reporter._getCoverageResult();
    expect(appliedCoverage()).toEqual([expected]);
  });
});
