/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import {tmpdir} from 'os';
import * as path from 'path';
import {pathToFileURL} from 'url';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import type {Config} from '@jest/types';
import type {
  AsyncTransformer,
  FixedRawSourceMap,
  Options,
  ReducedTransformOptions,
  ShouldInstrumentOptions,
  SyncTransformer,
  TransformedSource,
  Transformer,
  TransformerFactory,
} from '../types';

jest
  .mock('graceful-fs', () => ({
    ...jest.requireActual<typeof import('graceful-fs')>('graceful-fs'),
    /* eslint-disable sort-keys */
    readFileSync: jest.fn((path: string, options: string) => {
      mockInvariant(typeof path === 'string');

      expect(options).toBe('utf8');
      if (mockFs[path]) {
        return mockFs[path];
      }

      throw new Error(`Cannot read path '${path}'.`);
    }),
    writeFileSync: jest.fn<typeof import('fs').writeFileSync>(
      (path, data, options) => {
        mockInvariant(typeof path === 'string');
        mockInvariant(typeof data === 'string');
        expect(options).toBe('utf8');
        mockFs[path] = data;
      },
    ),

    unlinkSync: jest.fn<typeof import('fs').unlinkSync>(),
    statSync: jest.fn<typeof import('fs').statSync>(path => ({
      isFile() {
        mockInvariant(typeof path === 'string');
        return !!mockFs[path];
      },
      mtime: {getTime: () => 42, toString: () => '42'},
    })),

    existsSync: jest.fn<typeof import('fs').existsSync>(path => {
      mockInvariant(typeof path === 'string');

      return !!mockFs[path];
    }),
    /* eslint-enable */
  }))
  .mock('../mayHaveDebugger', () => ({__esModule: true, default: jest.fn()}))
  .mock('jest-haste-map', () => ({
    getStatic() {
      return {
        getCacheFilePath: (cacheDir: string, baseDir: string) =>
          cacheDir + baseDir,
      };
    },
  }))
  .mock('jest-util', () => ({
    ...jest.requireActual<typeof import('jest-util')>('jest-util'),
    createDirectory: jest.fn(),
  }))
  .mock('path', () => jest.requireActual<typeof import('path')>('path').posix);

jest.mock(
  'test_preprocessor',
  () => {
    const transformer: Transformer = {
      getCacheKey: jest.fn(() => 'ab'),
      process: (content, filename, config) => ({
        code: (require('dedent') as typeof import('dedent').default)`
          const TRANSFORMED = {
            filename: '${filename}',
            script: '${content}',
            config: '${JSON.stringify(config)}',
          };
        `,
      }),
    };

    return transformer;
  },
  {virtual: true},
);

jest.mock(
  'test_async_preprocessor',
  () => {
    const transformer: AsyncTransformer = {
      getCacheKeyAsync: jest.fn(() => Promise.resolve('ab')),
      processAsync: (content, filename, config) =>
        Promise.resolve({
          code: (require('dedent') as typeof import('dedent').default)`
          const TRANSFORMED = {
            filename: '${filename}',
            script: '${content}',
            config: '${JSON.stringify(config)}',
          };
        `,
        }),
    };

    return transformer;
  },
  {virtual: true},
);

jest.mock(
  'configureable-preprocessor',
  () => ({
    createTransformer: jest.fn(() => ({
      process: jest.fn().mockReturnValue({code: 'processedCode'}),
    })),
  }),
  {virtual: true},
);

jest.mock(
  'cache_fs_preprocessor',
  () => {
    const syncTransformer: SyncTransformer = {
      getCacheKey: jest.fn(() => 'ab'),
      process: jest.fn(() => ({code: 'processedCode'})),
    };
    return syncTransformer;
  },
  {virtual: true},
);

jest.mock(
  'cache_fs_async_preprocessor',
  () => {
    const asyncTransformer: AsyncTransformer = {
      getCacheKeyAsync: jest.fn(() => Promise.resolve('ab')),
      processAsync: jest.fn(() => Promise.resolve({code: 'processedCode'})),
    };
    return asyncTransformer;
  },
  {virtual: true},
);

jest.mock(
  'preprocessor-with-sourcemaps',
  () => ({
    getCacheKey: jest.fn(() => 'ab'),
    process: jest.fn(),
  }),
  {virtual: true},
);

jest.mock(
  'async-preprocessor-with-sourcemaps',
  () => ({
    getCacheKeyAsync: jest.fn(() => 'ab'),
    processAsync: jest.fn(),
  }),
  {virtual: true},
);

jest.mock(
  'css-preprocessor',
  () => {
    const transformer: Transformer = {
      getCacheKey: jest.fn(() => 'cd'),
      process: (content, filename) => ({
        code: (require('dedent') as typeof import('dedent').default)`
          module.exports = {
            filename: ${filename},
            rawFirstLine: ${content.split('\n', 1)[0]},
          };
        `,
      }),
    };

    return transformer;
  },
  {virtual: true},
);

jest.mock('passthrough-preprocessor', () => ({process: jest.fn()}), {
  virtual: true,
});

// No getCacheKey: the default cache key must account for edits to this file.
jest.mock(
  'editable-preprocessor',
  () => ({
    process: (content: string) => ({code: content}),
  }),
  {virtual: true},
);

// Bad preprocessor
jest.mock('skipped-required-props-preprocessor', () => ({}), {virtual: true});

// Bad preprocessor
jest.mock(
  'skipped-required-props-preprocessor-only-sync',
  () => ({process: () => ({code: ''})}),
  {virtual: true},
);

// Bad preprocessor
jest.mock(
  'skipped-required-props-preprocessor-only-async',
  () => ({processAsync: () => Promise.resolve({code: ''})}),
  {virtual: true},
);

// Bad preprocessor
jest.mock(
  'skipped-required-create-transformer-props-preprocessor',
  () => ({
    createTransformer() {
      return {};
    },
  }),
  {virtual: true},
);

jest.mock(
  'skipped-process-method-preprocessor',
  () => ({
    createTransformer() {
      return {process: jest.fn().mockReturnValue({code: 'code'})};
    },
  }),
  {virtual: true},
);

jest.mock(
  'async-factory',
  () => ({
    createTransformer() {
      return Promise.resolve({
        process: jest.fn().mockReturnValue({code: 'code'}),
      });
    },
  }),
  {virtual: true},
);

jest.mock(
  'factory-for-async-preprocessor',
  () => {
    const transformer: AsyncTransformer = {
      processAsync: jest.fn(() => Promise.resolve({code: 'code'})),
    };
    return {
      createTransformer() {
        return transformer;
      },
    };
  },
  {virtual: true},
);

const getCachePath = (
  mockFs: Record<string, string>,
  config: Config.ProjectConfig,
) => {
  for (const path in mockFs) {
    if (path.startsWith(config.cacheDirectory)) {
      return path;
    }
  }
  return null;
};

const getSourceMapComment = (sourceMapPath: string) =>
  `\n//# sourceMappingURL=${pathToFileURL(sourceMapPath).href}`;

// The URL of the saved map contains a hash of the config.
const withoutSourceMapUrl = (code: string) =>
  code.replace(/(?<=sourceMappingURL=)file:\S+$/, '<saved map>');

let createScriptTransformer: typeof import('../ScriptTransformer').createScriptTransformer;
let config: Config.ProjectConfig;
let fs: typeof import('fs');
let mockFs: Record<string, string>;
let object: <T>(input: T) => T;
let writeFileAtomic: typeof import('../writeFileAtomic');

jest.mock('../writeFileAtomic', () => ({
  __esModule: true,
  default: jest.fn<typeof import('../writeFileAtomic').default>(
    (filePath, data) => {
      mockFs[filePath] = data;
    },
  ),
}));

describe('ScriptTransformer', () => {
  const reset = () => {
    jest.resetModules();

    object = data =>
      Object.assign(Object.create(null) as Record<string, unknown>, data);

    mockFs = object({
      '/fruits/avocado.js': ['module.exports = "avocado";'].join('\n'),
      '/fruits/banana.js': ['module.exports = "banana";'].join('\n'),
      '/fruits/banana:colon.js': ['module.exports = "bananaColon";'].join('\n'),
      '/fruits/grapefruit.js': [
        'module.exports = function () { return "grapefruit"; }',
      ].join('\n'),
      '/fruits/kiwi.js': ['module.exports = () => "kiwi";'].join('\n'),
      '/fruits/mango.js': ['module.exports = () => "mango";'].join('\n'),
      '/fruits/package.json': ['{"name": "fruits"}'].join('\n'),
      '/node_modules/react.js': ['module.exports = "react";'].join('\n'),
      '/styles/App.css': ['root {', '  font-family: Helvetica;', '}'].join(
        '\n',
      ),
    });

    fs = require('graceful-fs') as typeof import('fs');

    writeFileAtomic =
      require('../writeFileAtomic') as typeof import('../writeFileAtomic');

    config = makeProjectConfig({
      cache: true,
      cacheDirectory: '/cache/',
      id: 'test',
      rootDir: '/',
      transformIgnorePatterns: ['/node_modules/'],
    });

    createScriptTransformer = (
      require('../ScriptTransformer') as typeof import('../ScriptTransformer')
    ).createScriptTransformer;
  };

  beforeEach(reset);
  afterEach(() => {
    jest.unmock('../shouldInstrument');
  });

  it('transforms a file properly', async () => {
    const scriptTransformer = await createScriptTransformer(config);
    const transformedBananaWithCoverage = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );

    expect(
      withoutSourceMapUrl(transformedBananaWithCoverage.code),
    ).toMatchSnapshot();

    // no-cache case
    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');

    // in-memory cache
    const transformedBananaWithCoverageAgain = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(transformedBananaWithCoverageAgain).toBe(
      transformedBananaWithCoverage,
    );

    const transformedKiwiWithCoverage = scriptTransformer.transform(
      '/fruits/kiwi.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(
      withoutSourceMapUrl(transformedKiwiWithCoverage.code),
    ).toMatchSnapshot();

    expect(transformedBananaWithCoverage.code).not.toEqual(
      transformedKiwiWithCoverage.code,
    );
    expect(transformedBananaWithCoverage.code).not.toMatch(/instrumented kiwi/);

    // If we disable coverage, we get a different result.
    const transformedKiwiWithoutCoverage = scriptTransformer.transform(
      '/fruits/kiwi.js',
      getCoverageOptions({collectCoverage: false}),
    );

    expect(transformedKiwiWithoutCoverage.code).not.toEqual(
      transformedKiwiWithCoverage.code,
    );
  });

  it('transforms a file async properly', async () => {
    const scriptTransformer = await createScriptTransformer(config);
    const transformedBananaWithCoverage =
      await scriptTransformer.transformAsync(
        '/fruits/banana.js',
        getCoverageOptions({collectCoverage: true}),
      );

    expect(
      withoutSourceMapUrl(transformedBananaWithCoverage.code),
    ).toMatchSnapshot();

    // no-cache case
    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');

    // in-memory cache
    const transformedBananaWithCoverageAgain =
      await scriptTransformer.transformAsync(
        '/fruits/banana.js',
        getCoverageOptions({collectCoverage: true}),
      );
    expect(transformedBananaWithCoverageAgain).toBe(
      transformedBananaWithCoverage,
    );

    const transformedKiwiWithCoverage = await scriptTransformer.transformAsync(
      '/fruits/kiwi.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(
      withoutSourceMapUrl(transformedKiwiWithCoverage.code),
    ).toMatchSnapshot();

    expect(transformedBananaWithCoverage.code).not.toEqual(
      transformedKiwiWithCoverage.code,
    );
    expect(transformedBananaWithCoverage.code).not.toMatch(/instrumented kiwi/);

    // If we disable coverage, we get a different result.
    const transformedKiwiWithoutCoverage =
      await scriptTransformer.transformAsync(
        '/fruits/kiwi.js',
        getCoverageOptions({collectCoverage: false}),
      );

    expect(transformedKiwiWithoutCoverage.code).not.toEqual(
      transformedKiwiWithCoverage.code,
    );
  });

  it("throws an error if `process` doesn't return an object containing `code` key with processed string", async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'passthrough-preprocessor', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const incorrectReturnValues = [
      [undefined, '/fruits/banana.js'],
      ['code', '/fruits/banana.js'],
      [{a: 'a'}, '/fruits/kiwi.js'],
      [[], '/fruits/grapefruit.js'],
    ];

    for (const [returnValue, filePath] of incorrectReturnValues) {
      mockInvariant(typeof filePath === 'string');
      jest
        .mocked(
          (require('passthrough-preprocessor') as SyncTransformer).process,
        )
        .mockReturnValue(returnValue);
      expect(() =>
        scriptTransformer.transform(filePath, getCoverageOptions()),
      ).toThrowErrorMatchingSnapshot();
    }

    const correctReturnValues = [[{code: 'code'}, '/fruits/kiwi.js']];

    for (const [returnValue, filePath] of correctReturnValues) {
      mockInvariant(typeof filePath === 'string');
      jest
        .mocked(
          (require('passthrough-preprocessor') as SyncTransformer).process,
        )
        .mockReturnValue(returnValue);
      expect(() =>
        scriptTransformer.transform(filePath, getCoverageOptions()),
      ).not.toThrow();
    }
  });

  it("throws an error if `processAsync` doesn't return a promise of object containing `code` key with processed string", async () => {
    const incorrectReturnValues: Array<[unknown, string]> = [
      [undefined, '/fruits/banana.js'],
      ['code', '/fruits/avocado.js'],
      [{a: 'a'}, '/fruits/kiwi.js'],
      [[], '/fruits/grapefruit.js'],
    ];

    const correctReturnValues: Array<[TransformedSource, string]> = [
      [{code: 'code'}, '/fruits/mango.js'],
    ];

    const buildPromise = async ([returnValue, filePath]: [
      TransformedSource,
      string,
    ]): Promise<any> => {
      const processorName = `passthrough-preprocessor${filePath.replaceAll(
        /\.|\//g,
        '-',
      )}`;

      jest.doMock(
        processorName,
        () => ({
          processAsync: jest.fn(),
        }),
        {virtual: true},
      );
      const transformer = require(processorName) as AsyncTransformer;
      jest.mocked(transformer.processAsync).mockResolvedValue(returnValue);

      config = {
        ...config,
        transform: [...incorrectReturnValues, ...correctReturnValues].map(
          ([_, filePath]) => [filePath, processorName, {}],
        ),
      };

      const scriptTransformer = await createScriptTransformer(config);

      return scriptTransformer.transformAsync(filePath, getCoverageOptions());
    };

    const promisesToReject = incorrectReturnValues
      .map(buildPromise)
      .map(promise => expect(promise).rejects.toThrowErrorMatchingSnapshot());

    const promisesToResolve = correctReturnValues
      .map(buildPromise)
      .map(promise => expect(promise).resolves.toHaveProperty('code'));

    await Promise.all([...promisesToReject, ...promisesToResolve]);
  });

  it('throws an error if neither `process` nor `processAsync` is defined', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'skipped-required-props-preprocessor', {}]],
    };
    await expect(() =>
      createScriptTransformer(config),
    ).rejects.toThrowErrorMatchingSnapshot();
  });

  it("(in sync mode) throws an error if `process` isn't defined", async () => {
    config = {
      ...config,
      transform: [
        ['\\.js$', 'skipped-required-props-preprocessor-only-async', {}],
      ],
    };
    const scriptTransformer = await createScriptTransformer(config);
    expect(() =>
      scriptTransformer.transformSource(
        'sample.js',
        '',
        getTransformOptions(false),
      ),
    ).toThrowErrorMatchingSnapshot();
  });

  it('(in async mode) handles only sync `process`', async () => {
    config = {
      ...config,
      transform: [
        ['\\.js$', 'skipped-required-props-preprocessor-only-sync', {}],
      ],
    };
    const scriptTransformer = await createScriptTransformer(config);
    expect(
      await scriptTransformer.transformSourceAsync(
        'sample.js',
        '',
        getTransformOptions(false),
      ),
    ).toBeDefined();
  });

  it('handle async createTransformer', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'async-factory', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);
    expect(
      await scriptTransformer.transformSourceAsync(
        'sample.js',
        '',
        getTransformOptions(false),
      ),
    ).toBeDefined();
  });

  it('throws an error if createTransformer returns object without `process` method', async () => {
    config = {
      ...config,
      transform: [
        [
          '\\.js$',
          'skipped-required-create-transformer-props-preprocessor',
          {},
        ],
      ],
    };
    await expect(() =>
      createScriptTransformer(config),
    ).rejects.toThrowErrorMatchingSnapshot();
  });

  it("shouldn't throw error without process method. But with correct createTransformer method", async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'skipped-process-method-preprocessor', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);
    expect(() =>
      scriptTransformer.transformSource(
        'sample.js',
        '',
        getTransformOptions(false),
      ),
    ).not.toThrow();
  });

  it("in async mode, shouldn't throw if createTransformer returns an preprocessor with `process` or `processAsync`", async () => {
    config = {
      ...config,
      transform: [
        ['async-sample.js', 'factory-for-async-preprocessor', {}],
        ['sync-sample.js', 'skipped-process-method-preprocessor', {}],
      ],
    };
    const scriptTransformer = await createScriptTransformer(config);
    await Promise.all([
      expect(
        scriptTransformer.transformSourceAsync(
          'async-sample.js',
          '',
          getTransformOptions(false),
        ),
      ).resolves.toBeDefined(),
      expect(
        scriptTransformer.transformSourceAsync(
          'sync-sample.js',
          '',
          getTransformOptions(false),
        ),
      ).resolves.toBeDefined(),
    ]);
  });

  it('uses the supplied preprocessor', async () => {
    config = {...config, transform: [['\\.js$', 'test_preprocessor', {}]]};
    const scriptTransformer = await createScriptTransformer(config);
    const res1 = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(
      (require('test_preprocessor') as SyncTransformer).getCacheKey,
    ).toHaveBeenCalled();

    expect(res1.code).toMatchSnapshot();

    const res2 = scriptTransformer.transform(
      '/node_modules/react.js',
      getCoverageOptions(),
    );
    // ignores preprocessor
    expect(res2.code).toMatchSnapshot();
  });

  it('invalidates the transform cache when a transformer without getCacheKey is edited', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'editable-preprocessor', {}]],
    };
    mockFs['editable-preprocessor'] = 'transformer version 1';
    const scriptTransformer = await createScriptTransformer(config);
    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());
    const firstCachePath = getCachePath(mockFs, config);
    expect(firstCachePath).not.toBeNull();

    // Simulate a later run after the transformer file was edited: a fresh
    // module registry (so no in-memory cache) over the same on-disk cache.
    mockFs['editable-preprocessor'] = 'transformer version 2, changed';
    jest.resetModules();
    const createScriptTransformerAgain = (
      require('../ScriptTransformer') as typeof import('../ScriptTransformer')
    ).createScriptTransformer;
    const scriptTransformerAgain = await createScriptTransformerAgain(config);
    scriptTransformerAgain.transform('/fruits/banana.js', getCoverageOptions());

    const cachePaths = Object.keys(mockFs).filter(path =>
      path.startsWith(config.cacheDirectory),
    );
    expect(cachePaths).toHaveLength(2);
    expect(cachePaths).toContain(firstCachePath);
  });

  describe('stack trace limit', () => {
    const originalStackTraceLimit = Error.stackTraceLimit;

    beforeEach(() => {
      config = {
        ...config,
        transform: [['\\.js$', 'cache_fs_preprocessor', {}]],
      };
    });

    afterEach(() => {
      Error.stackTraceLimit = originalStackTraceLimit;
    });

    it.each([
      {expected: 10, limit: 100},
      {expected: 5, limit: 5},
    ])(
      'is $expected in sync `process` when the outer limit is $limit',
      async ({expected, limit}) => {
        let limitInProcess: number | undefined;
        jest
          .mocked((require('cache_fs_preprocessor') as SyncTransformer).process)
          .mockImplementation(() => {
            limitInProcess = Error.stackTraceLimit;
            return {code: 'processedCode'};
          });
        const scriptTransformer = await createScriptTransformer(config);

        Error.stackTraceLimit = limit;
        scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());

        expect(limitInProcess).toBe(expected);
        expect(Error.stackTraceLimit).toBe(limit);
      },
    );

    it('is 10 in sync `process` of an async transform', async () => {
      let limitInProcess: number | undefined;
      jest
        .mocked((require('cache_fs_preprocessor') as SyncTransformer).process)
        .mockImplementation(() => {
          limitInProcess = Error.stackTraceLimit;
          return {code: 'processedCode'};
        });
      const scriptTransformer = await createScriptTransformer(config);

      Error.stackTraceLimit = 100;
      await scriptTransformer.transformAsync(
        '/fruits/banana.js',
        getCoverageOptions(),
      );

      expect(limitInProcess).toBe(10);
      expect(Error.stackTraceLimit).toBe(100);
    });

    it('is the outer limit in `processAsync`', async () => {
      config = {
        ...config,
        transform: [['\\.js$', 'cache_fs_async_preprocessor', {}]],
      };
      let limitInProcess: number | undefined;
      jest
        .mocked(
          (require('cache_fs_async_preprocessor') as AsyncTransformer)
            .processAsync,
        )
        .mockImplementation(async () => {
          limitInProcess = Error.stackTraceLimit;
          return {code: 'processedCode'};
        });
      const scriptTransformer = await createScriptTransformer(config);

      Error.stackTraceLimit = 100;
      await scriptTransformer.transformAsync(
        '/fruits/banana.js',
        getCoverageOptions(),
      );

      expect(limitInProcess).toBe(100);
    });

    it('is restored when `process` throws', async () => {
      jest
        .mocked((require('cache_fs_preprocessor') as SyncTransformer).process)
        .mockImplementation(() => {
          throw new Error('cannot transform');
        });
      const scriptTransformer = await createScriptTransformer(config);

      Error.stackTraceLimit = 100;

      expect(() =>
        scriptTransformer.transform('/fruits/banana.js', getCoverageOptions()),
      ).toThrow('cannot transform');
      expect(Error.stackTraceLimit).toBe(100);
    });

    it('does not hide the importing file when `process` throws', async () => {
      const throwAtDepth = (depth: number): never => {
        if (depth === 0) {
          throw new Error('cannot transform');
        }
        return throwAtDepth(depth - 1);
      };
      jest
        .mocked((require('cache_fs_preprocessor') as SyncTransformer).process)
        .mockImplementation(() => throwAtDepth(20));
      const scriptTransformer = await createScriptTransformer(config);
      const importingFile = () =>
        scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());

      Error.stackTraceLimit = 100;

      expect(importingFile).toThrow(
        expect.objectContaining({
          message: 'cannot transform',
          stack: expect.stringContaining('at importingFile '),
        }),
      );
    });
  });

  it('in async mode, uses the supplied preprocessor', async () => {
    config = {...config, transform: [['\\.js$', 'test_preprocessor', {}]]};
    const scriptTransformer = await createScriptTransformer(config);
    const res1 = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(
      (require('test_preprocessor') as SyncTransformer).getCacheKey,
    ).toHaveBeenCalled();

    expect(res1.code).toMatchSnapshot();

    const res2 = await scriptTransformer.transformAsync(
      '/node_modules/react.js',
      getCoverageOptions(),
    );
    // ignores preprocessor
    expect(res2.code).toMatchSnapshot();
  });

  it('in async mode, uses the supplied async preprocessor', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'test_async_preprocessor', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);
    const res1 = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(
      (require('test_async_preprocessor') as AsyncTransformer).getCacheKeyAsync,
    ).toHaveBeenCalled();

    expect(res1.code).toMatchSnapshot();

    const res2 = await scriptTransformer.transformAsync(
      '/node_modules/react.js',
      getCoverageOptions(),
    );
    // ignores preprocessor
    expect(res2.code).toMatchSnapshot();
  });

  it('uses multiple preprocessors', async () => {
    config = {
      ...config,
      transform: [
        ['\\.js$', 'test_preprocessor', {}],
        ['\\.css$', 'css-preprocessor', {}],
      ],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const res1 = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    const res2 = scriptTransformer.transform(
      '/styles/App.css',
      getCoverageOptions(),
    );

    expect(
      (require('test_preprocessor') as SyncTransformer).getCacheKey,
    ).toHaveBeenCalled();
    expect(
      (require('css-preprocessor') as SyncTransformer).getCacheKey,
    ).toHaveBeenCalled();
    expect(res1.code).toMatchSnapshot();
    expect(res2.code).toMatchSnapshot();

    const res3 = scriptTransformer.transform(
      '/node_modules/react.js',
      getCoverageOptions(),
    );
    // ignores preprocessor
    expect(res3.code).toMatchSnapshot();
  });

  it('uses mixture of sync/async preprocessors', async () => {
    config = {
      ...config,
      transform: [
        ['\\.js$', 'test_async_preprocessor', {}],
        ['\\.css$', 'css-preprocessor', {}],
      ],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const res1 = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    const res2 = await scriptTransformer.transformAsync(
      '/styles/App.css',
      getCoverageOptions(),
    );

    expect(
      (require('test_async_preprocessor') as AsyncTransformer).getCacheKeyAsync,
    ).toHaveBeenCalled();
    expect(
      (require('css-preprocessor') as SyncTransformer).getCacheKey,
    ).toHaveBeenCalled();
    expect(res1.code).toMatchSnapshot();
    expect(res2.code).toMatchSnapshot();

    const res3 = await scriptTransformer.transformAsync(
      '/node_modules/react.js',
      getCoverageOptions(),
    );
    // ignores preprocessor
    expect(res3.code).toMatchSnapshot();
  });

  it('writes source map if preprocessor supplies it', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const map = {
      mappings: ';AAAA',
      version: 3,
    };

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map,
      });

    const result = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    const mapStr = JSON.stringify(map);
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      mapStr,
    );
  });

  it('writes only the source map when `config.cache` is false', async () => {
    config = {
      ...config,
      cache: false,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const map = {
      mappings: ';AAAA',
      version: 3,
    };

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map,
      });

    const result = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    expect(result.code).toBe('content');
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(1);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      JSON.stringify(map),
    );
  });

  it('in async mode, writes source map if preprocessor supplies it', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const map = {
      mappings: ';AAAA',
      version: 3,
    };

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    const mapStr = JSON.stringify(map);
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      mapStr,
    );
  });

  it('in async mode, writes source map if async preprocessor supplies it', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'async-preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const map = {
      mappings: ';AAAA',
      version: 3,
    };

    jest
      .mocked(
        (require('async-preprocessor-with-sourcemaps') as AsyncTransformer)
          .processAsync,
      )
      .mockResolvedValue({
        code: 'content',
        map,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    const mapStr = JSON.stringify(map);
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      mapStr,
    );
  });

  it('writes source map if preprocessor inlines it', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const sourceMap = JSON.stringify({
      mappings: 'AAAA,IAAM,CAAC,GAAW,CAAC,CAAC',
      version: 3,
    });

    const content =
      'var x = 1;\n' +
      `//# sourceMappingURL=data:application/json;base64,${Buffer.from(
        sourceMap,
      ).toString('base64')}`;

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: content,
      });

    const result = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      sourceMap,
    );
  });

  it('in async mode, writes source map if preprocessor inlines it', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const sourceMap = JSON.stringify({
      mappings: 'AAAA,IAAM,CAAC,GAAW,CAAC,CAAC',
      version: 3,
    });

    const content =
      'var x = 1;\n' +
      `//# sourceMappingURL=data:application/json;base64,${Buffer.from(
        sourceMap,
      ).toString('base64')}`;

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: content,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      sourceMap,
    );
  });

  it('writes source map if async preprocessor inlines it', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'async-preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const sourceMap = JSON.stringify({
      mappings: 'AAAA,IAAM,CAAC,GAAW,CAAC,CAAC',
      version: 3,
    });

    const content =
      'var x = 1;\n' +
      `//# sourceMappingURL=data:application/json;base64,${Buffer.from(
        sourceMap,
      ).toString('base64')}`;

    jest
      .mocked(
        (require('async-preprocessor-with-sourcemaps') as AsyncTransformer)
          .processAsync,
      )
      .mockResolvedValue({code: content});

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      sourceMap,
    );
  });

  describe('inline source maps', () => {
    const inlineSourceMap = `//# sourceMappingURL=data:application/json;base64,${Buffer.from(
      JSON.stringify({mappings: 'AAAA', sources: [], version: 3}),
    ).toString('base64')}`;

    const transform = async (transformed: TransformedSource) => {
      config = {
        ...config,
        transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
      };
      const scriptTransformer = await createScriptTransformer(config);
      jest
        .mocked(
          (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
        )
        .mockReturnValue(transformed);

      return scriptTransformer.transform(
        '/fruits/banana.js',
        getCoverageOptions(),
      );
    };

    it.each(['', '\n'])(
      'refers to the saved map instead, with %j after it',
      async end => {
        const result = await transform({
          code: `var x = 1;\n${inlineSourceMap}${end}`,
        });

        const code = `var x = 1;${getSourceMapComment(result.sourceMapPath!)}`;
        expect(result.code).toBe(code);
        const cachedCode = mockFs[result.sourceMapPath!.slice(0, -4)];
        expect(cachedCode.slice(34)).toBe(code);
      },
    );

    describe('with a debugger', () => {
      const code = `var x = 1;\n${inlineSourceMap}`;
      const map = {
        mappings: ';AAAA',
        names: [],
        sources: ['banana.ts'],
        version: 3,
      };
      const absoluteMap = {
        ...map,
        sources: [pathToFileURL(path.resolve('/fruits/banana.ts')).href],
      };

      const openDebugger = () => {
        jest
          .mocked(
            jest.requireMock<typeof import('../mayHaveDebugger')>(
              '../mayHaveDebugger',
            ).default,
          )
          .mockReturnValue(true);
      };

      beforeEach(openDebugger);

      // Keeps the cache folder, but nothing that is in memory.
      const createAnotherScriptTransformer = () => {
        const previous = {config, mockFs};
        reset();
        ({config, mockFs} = previous);
        openDebugger();
        return createScriptTransformer(config);
      };

      const getInlineMap = (code: string) =>
        JSON.parse(
          Buffer.from(
            /^var x = 1;\n\/\/# sourceMappingURL=data:application\/json;base64,(\S+)$/.exec(
              code,
            )![1],
            'base64',
          ).toString(),
        );

      it('returns the saved map inline, but saves the code without it', async () => {
        const result = await transform({code, map});

        expect(getInlineMap(result.code)).toEqual(absoluteMap);
        expect(mockFs[result.sourceMapPath!.slice(0, -4)]).toContain(
          getSourceMapComment(result.sourceMapPath!),
        );
      });

      it('keeps the cached code if the saved map is missing', async () => {
        const {sourceMapPath} = await transform({code, map});
        delete mockFs[sourceMapPath!];

        const scriptTransformer = await createAnotherScriptTransformer();
        const result = scriptTransformer.transform(
          '/fruits/banana.js',
          getCoverageOptions(),
        );

        expect(result.code).toBe(
          `var x = 1;${getSourceMapComment(sourceMapPath!)}`,
        );
      });

      it('returns the saved map inline for asynchronous transforms', async () => {
        await transform({code, map});
        const scriptTransformer = await createAnotherScriptTransformer();
        const result = await scriptTransformer.transformAsync(
          '/fruits/banana.js',
          getCoverageOptions(),
        );

        expect(getInlineMap(result.code)).toEqual(absoluteMap);
      });

      it('keeps a comment that does not name the saved map', async () => {
        const otherCode = 'var x = 1;\n//# sourceMappingURL=banana.js.map';
        const result = await transform({code: otherCode, map});

        expect(result.code).toBe(otherCode);
      });
    });

    it('only replaces the last comment', async () => {
      const code = `var x = \`\n${inlineSourceMap}\`;`;
      const result = await transform({code: `${code}\n${inlineSourceMap}`});

      expect(result.code).toBe(
        `${code}${getSourceMapComment(result.sourceMapPath!)}`,
      );
    });

    it('refers to the saved map if the transformer also returns the map', async () => {
      const map = {mappings: ';AAAA', names: [], sources: [], version: 3};
      const result = await transform({
        code: `var x = 1;\n${inlineSourceMap}`,
        map,
      });

      expect(mockFs[result.sourceMapPath!]).toBe(JSON.stringify(map));
      expect(result.code).toBe(
        `var x = 1;${getSourceMapComment(result.sourceMapPath!)}`,
      );
    });

    it('gives the saved map the full location of its sources', async () => {
      const save = async (map: Partial<FixedRawSourceMap>) => {
        const result = await transform({
          code: `var x = 1;\n${inlineSourceMap}`,
          map: {mappings: 'AAAA', version: 3, ...map} as FixedRawSourceMap,
        });
        return JSON.parse(mockFs[result.sourceMapPath!]);
      };

      await expect(
        save({
          sources: [
            'banana.ts',
            '../a b/apple.ts',
            '/fruits/kiwi.ts',
            'webpack:///pear.ts',
            null,
          ],
        }),
      ).resolves.toEqual({
        mappings: 'AAAA',
        sources: [
          pathToFileURL('/fruits/banana.ts').href,
          pathToFileURL('/a b/apple.ts').href,
          pathToFileURL('/fruits/kiwi.ts').href,
          'webpack:///pear.ts',
          null,
        ],
        version: 3,
      });
    });

    it.each([
      {sourceRoot: './src/', sources: ['banana.ts']},
      {sources: ['banana%20split.ts']},
      {sources: ['banana.ts', 'banana.vue?script']},
      {sources: ['banana #1.ts']},
      {sections: []},
    ])(
      'keeps the inline map if it is not clear where its sources are: %j',
      async partialMap => {
        const code = `var x = 1;\n${inlineSourceMap}`;
        const map = {mappings: 'AAAA', version: 3, ...partialMap};
        const result = await transform({
          code,
          map: map as unknown as FixedRawSourceMap,
        });

        expect(result.code).toBe(code);
        expect(JSON.parse(mockFs[result.sourceMapPath!])).toEqual(map);
      },
    );

    it('keeps the inline map if the transformer also returns a map as a string', async () => {
      const code = `var x = 1;\n${inlineSourceMap}`;
      const map = JSON.stringify({
        mappings: 'AAAA',
        sources: ['banana.ts'],
        version: 3,
      });
      const result = await transform({code, map});

      expect(result.code).toBe(code);
      expect(mockFs[result.sourceMapPath!]).toBe(map);
    });

    it.each([
      ['code follows it', `var x = 1;\n${inlineSourceMap}\nvar y = 2;`],
      ['it is not on its own line', `var x = 1; ${inlineSourceMap}`],
      ['it is not inline', 'var x = 1;\n//# sourceMappingURL=banana.js.map'],
      ['it is in a template literal', `var x = \`\n${inlineSourceMap}\`;`],
    ])('keeps the comment and the map if %s', async (_, code) => {
      const map = {mappings: 'AAAA', sources: ['banana.ts'], version: 3};
      const result = await transform({code, map: map as FixedRawSourceMap});

      expect(JSON.parse(mockFs[result.sourceMapPath!])).toEqual(map);
      expect(result.code).toBe(code);
    });
  });

  it('warns of unparsable inlined source maps from the preprocessor', async () => {
    const warn = console.warn;
    console.warn = jest.fn();

    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const sourceMap = JSON.stringify({
      mappings: 'AAAA,IAAM,CAAC,GAAW,CAAC,CAAC',
      version: 3,
    });

    // Cut off the inlined map prematurely with slice so the JSON ends abruptly
    const content =
      'var x = 1;\n' +
      `//# sourceMappingURL=data:application/json;base64,${Buffer.from(
        sourceMap,
      )
        .toString('base64')
        .slice(0, 16)}`;

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: content,
      });

    const result = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toBeNull();
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(1);

    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(jest.mocked(console.warn).mock.calls[0][0]).toMatchSnapshot();
    console.warn = warn;
  });

  it('in async mode, warns of unparsable inlined source maps from the preprocessor', async () => {
    const warn = console.warn;
    console.warn = jest.fn();

    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const sourceMap = JSON.stringify({
      mappings: 'AAAA,IAAM,CAAC,GAAW,CAAC,CAAC',
      version: 3,
    });

    // Cut off the inlined map prematurely with slice so the JSON ends abruptly
    const content =
      'var x = 1;\n' +
      `//# sourceMappingURL=data:application/json;base64,${Buffer.from(
        sourceMap,
      )
        .toString('base64')
        .slice(0, 16)}`;

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: content,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toBeNull();
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(1);

    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(jest.mocked(console.warn).mock.calls[0][0]).toMatchSnapshot();
    console.warn = warn;
  });

  it('warns of unparsable inlined source maps from the async preprocessor', async () => {
    const warn = console.warn;
    console.warn = jest.fn();

    config = {
      ...config,
      transform: [['\\.js$', 'async-preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const sourceMap = JSON.stringify({
      mappings: 'AAAA,IAAM,CAAC,GAAW,CAAC,CAAC',
      version: 3,
    });

    // Cut off the inlined map prematurely with slice so the JSON ends abruptly
    const content =
      'var x = 1;\n' +
      `//# sourceMappingURL=data:application/json;base64,${Buffer.from(
        sourceMap,
      )
        .toString('base64')
        .slice(0, 16)}`;

    jest
      .mocked(
        (require('async-preprocessor-with-sourcemaps') as AsyncTransformer)
          .processAsync,
      )
      .mockResolvedValue({code: content});

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toBeNull();
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(1);

    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(jest.mocked(console.warn).mock.calls[0][0]).toMatchSnapshot();
    console.warn = warn;
  });

  // this duplicates with 'writes source map if preprocessor supplies it'
  it('writes source maps if given by the transformer', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    const map = {
      mappings: ';AAAA',
      version: 3,
    };

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map,
      });

    const result = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions(),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      JSON.stringify(map),
    );
  });

  it('does not write source map if not given by the transformer', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map: null,
      });

    const result = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toBeFalsy();
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(1);
  });

  it('in async mode, does not write source map if not given by the transformer', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map: null,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toBeFalsy();
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(1);
  });

  it('does not write source map if not given by the async preprocessor', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'async-preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    jest
      .mocked(
        (require('async-preprocessor-with-sourcemaps') as AsyncTransformer)
          .processAsync,
      )
      .mockResolvedValue({
        code: 'content',
        map: null,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toBeFalsy();
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(1);
  });

  it('should write a source map for the instrumented file when transformed', async () => {
    const transformerConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(transformerConfig);

    const map = {
      mappings: ';AAAA',
      version: 3,
    };

    // A map from the original source to the instrumented output
    /* eslint-disable sort-keys */
    const instrumentedCodeMap: FixedRawSourceMap = {
      version: 3,
      names: ['cov_25u22311x4', 'actualCoverage', 's', 'content'],
      sources: [pathToFileURL('/fruits/banana.js').href],
      sourcesContent: ['content'],
      mappings:
        ';;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;IAeY;IAAAA,cAAA,YAAAA,CAAA;MAAA,OAAAC,cAAA;IAAA;EAAA;EAAA,OAAAA,cAAA;AAAA;AAAAD,cAAA;AAAAA,cAAA,GAAAE,CAAA;AAfZC,OAAO',
      ignoreList: [],
    };
    /* eslint-enable */

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map,
      });

    const result = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      JSON.stringify(instrumentedCodeMap),
    );

    // Allows debugging of original source when running instrumented code
    expect(result.code).toContain(getSourceMapComment(result.sourceMapPath!));
  });

  it('in async mode, should write a source map for the instrumented file when transformed', async () => {
    const transformerConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(transformerConfig);

    const map = {
      mappings: ';AAAA',
      version: 3,
    };

    // A map from the original source to the instrumented output
    /* eslint-disable sort-keys */
    const instrumentedCodeMap = {
      version: 3,
      names: ['cov_25u22311x4', 'actualCoverage', 's', 'content'],
      sources: [pathToFileURL('/fruits/banana.js').href],
      sourcesContent: ['content'],
      mappings:
        ';;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;IAeY;IAAAA,cAAA,YAAAA,CAAA;MAAA,OAAAC,cAAA;IAAA;EAAA;EAAA,OAAAA,cAAA;AAAA;AAAAD,cAAA;AAAAA,cAAA,GAAAE,CAAA;AAfZC,OAAO',
      ignoreList: [],
    };
    /* eslint-enable */

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      JSON.stringify(instrumentedCodeMap),
    );

    // Allows debugging of original source when running instrumented code
    expect(result.code).toContain(getSourceMapComment(result.sourceMapPath!));
  });

  it('should write a source map for the instrumented file when async transformed', async () => {
    const transformerConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'async-preprocessor-with-sourcemaps', {}]],
    };
    const scriptTransformer = await createScriptTransformer(transformerConfig);

    const map = {
      mappings: ';AAAA',
      version: 3,
    };

    // A map from the original source to the instrumented output
    /* eslint-disable sort-keys */
    const instrumentedCodeMap = {
      version: 3,
      names: ['cov_25u22311x4', 'actualCoverage', 's', 'content'],
      sources: [pathToFileURL('/fruits/banana.js').href],
      sourcesContent: ['content'],
      mappings:
        ';;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;IAeY;IAAAA,cAAA,YAAAA,CAAA;MAAA,OAAAC,cAAA;IAAA;EAAA;EAAA,OAAAA,cAAA;AAAA;AAAAD,cAAA;AAAAA,cAAA,GAAAE,CAAA;AAfZC,OAAO',
      ignoreList: [],
    };
    /* eslint-enable */

    jest
      .mocked(
        (require('async-preprocessor-with-sourcemaps') as AsyncTransformer)
          .processAsync,
      )
      .mockResolvedValue({
        code: 'content',
        map,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      JSON.stringify(instrumentedCodeMap),
    );

    // Allows debugging of original source when running instrumented code
    expect(result.code).toContain(getSourceMapComment(result.sourceMapPath!));
  });

  it('should write a source map for the instrumented file when not transformed', async () => {
    const scriptTransformer = await createScriptTransformer(config);

    // A map from the original source to the instrumented output
    /* eslint-disable sort-keys */
    const instrumentedCodeMap = {
      version: 3,
      names: ['cov_25u22311x4', 'actualCoverage', 's', 'module', 'exports'],
      sources: [pathToFileURL('/fruits/banana.js').href],
      sourcesContent: ['module.exports = "banana";'],
      mappings:
        ';;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;IAeY;IAAAA,cAAA,YAAAA,CAAA;MAAA,OAAAC,cAAA;IAAA;EAAA;EAAA,OAAAA,cAAA;AAAA;AAAAD,cAAA;AAAAA,cAAA,GAAAE,CAAA;AAfZC,MAAM,CAACC,OAAO,GAAG,QAAQ',
      ignoreList: [],
    };
    /* eslint-enable */

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map: null,
      });

    const result = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      JSON.stringify(instrumentedCodeMap),
    );

    // Allows debugging of original source when running instrumented code
    expect(result.code).toContain(getSourceMapComment(result.sourceMapPath!));
  });

  it('in async mode, should write a source map for the instrumented file when not transformed', async () => {
    const scriptTransformer = await createScriptTransformer(config);

    // A map from the original source to the instrumented output
    /* eslint-disable sort-keys */
    const instrumentedCodeMap = {
      version: 3,
      names: ['cov_25u22311x4', 'actualCoverage', 's', 'module', 'exports'],
      sources: [pathToFileURL('/fruits/banana.js').href],
      sourcesContent: ['module.exports = "banana";'],
      mappings:
        ';;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;IAeY;IAAAA,cAAA,YAAAA,CAAA;MAAA,OAAAC,cAAA;IAAA;EAAA;EAAA,OAAAA,cAAA;AAAA;AAAAD,cAAA;AAAAA,cAAA,GAAAE,CAAA;AAfZC,MAAM,CAACC,OAAO,GAAG,QAAQ',
      ignoreList: [],
    };
    /* eslint-enable */

    jest
      .mocked(
        (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
      )
      .mockReturnValue({
        code: 'content',
        map: null,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      JSON.stringify(instrumentedCodeMap),
    );

    // Allows debugging of original source when running instrumented code
    expect(result.code).toContain(getSourceMapComment(result.sourceMapPath!));
  });

  it('should write a source map for the instrumented file when not transformed by async preprocessor', async () => {
    const scriptTransformer = await createScriptTransformer(config);

    // A map from the original source to the instrumented output
    /* eslint-disable sort-keys */
    const instrumentedCodeMap = {
      version: 3,
      names: ['cov_25u22311x4', 'actualCoverage', 's', 'module', 'exports'],
      sources: [pathToFileURL('/fruits/banana.js').href],
      sourcesContent: ['module.exports = "banana";'],
      mappings:
        ';;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;IAeY;IAAAA,cAAA,YAAAA,CAAA;MAAA,OAAAC,cAAA;IAAA;EAAA;EAAA,OAAAA,cAAA;AAAA;AAAAD,cAAA;AAAAA,cAAA,GAAAE,CAAA;AAfZC,MAAM,CAACC,OAAO,GAAG,QAAQ',
      ignoreList: [],
    };
    /* eslint-enable */

    jest
      .mocked(
        (require('async-preprocessor-with-sourcemaps') as AsyncTransformer)
          .processAsync,
      )
      .mockResolvedValue({
        code: 'content',
        map: null,
      });

    const result = await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    expect(result.sourceMapPath).toEqual(expect.any(String));
    expect(writeFileAtomic.default).toHaveBeenCalledTimes(2);
    expect(writeFileAtomic.default).toHaveBeenCalledWith(
      result.sourceMapPath,
      JSON.stringify(instrumentedCodeMap),
    );

    // Allows debugging of original source when running instrumented code
    expect(result.code).toContain(getSourceMapComment(result.sourceMapPath!));
  });

  it('passes expected transform options to getCacheKey', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {configKey: 'configValue'}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );

    const {getCacheKey} = require('test_preprocessor') as SyncTransformer;
    expect(getCacheKey).toMatchSnapshot();
  });

  it('in async mode, passes expected transform options to getCacheKey', async () => {
    config = {
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {configKey: 'configValue'}]],
    };
    const scriptTransformer = await createScriptTransformer(config);

    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );

    const {getCacheKey} = require('test_preprocessor') as SyncTransformer;
    expect(getCacheKey).toMatchSnapshot();
  });

  it('passes expected transform options to getCacheKeyAsync', async () => {
    config = {
      ...config,
      transform: [
        ['\\.js$', 'test_async_preprocessor', {configKey: 'configValue'}],
      ],
    };
    const scriptTransformer = await createScriptTransformer(config);

    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );

    const {getCacheKeyAsync} =
      require('test_async_preprocessor') as AsyncTransformer;
    expect(getCacheKeyAsync).toMatchSnapshot();
  });

  it('creates transformer with config', async () => {
    const transformerConfig = {};
    config = Object.assign(config, {
      transform: [['\\.js$', 'configureable-preprocessor', transformerConfig]],
    });
    const scriptTransformer = await createScriptTransformer(config);

    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());
    expect(
      (
        require('configureable-preprocessor') as TransformerFactory<SyncTransformer>
      ).createTransformer,
    ).toHaveBeenCalledWith(transformerConfig);
  });

  it('passes correct config to a preprocessor used multiple times', async () => {
    const transformerConfig1 = {};
    const transformerConfig2 = {};

    config = Object.assign(config, {
      transform: [
        // same preprocessor
        [
          // *only* /fruits/banana.js
          '/fruits/banana\\.js$',
          'configureable-preprocessor',
          transformerConfig1,
        ],
        [
          // *not* /fruits/banana.js
          '/fruits/(?!banana)\\w+\\.js$',
          'configureable-preprocessor',
          transformerConfig2,
        ],
      ],
    });

    const scriptTransformer = await createScriptTransformer(config);

    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());
    expect(
      (
        require('configureable-preprocessor') as TransformerFactory<SyncTransformer>
      ).createTransformer,
    ).toHaveBeenLastCalledWith(transformerConfig1);

    scriptTransformer.transform('/fruits/kiwi.js', getCoverageOptions());
    expect(
      (
        require('configureable-preprocessor') as TransformerFactory<SyncTransformer>
      ).createTransformer,
    ).toHaveBeenLastCalledWith(transformerConfig2);
  });

  it('reads values from the cache', async () => {
    const transformConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    };
    let scriptTransformer = await createScriptTransformer(transformConfig);
    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());

    const cachePath = getCachePath(mockFs, config);
    expect(writeFileAtomic.default).toHaveBeenCalled();
    expect(jest.mocked(writeFileAtomic.default).mock.calls[0][0]).toBe(
      cachePath,
    );

    // Cache the state in `mockFsCopy`
    const mockFsCopy = mockFs;
    jest.resetModules();
    reset();

    // Restore the cached fs
    mockFs = mockFsCopy;
    scriptTransformer = await createScriptTransformer(transformConfig);
    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());

    expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
    expect(fs.readFileSync).toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).not.toHaveBeenCalled();

    // Don't read from the cache when `config.cache` is false.
    jest.resetModules();
    reset();
    mockFs = mockFsCopy;
    transformConfig.cache = false;
    scriptTransformer = await createScriptTransformer(transformConfig);
    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());

    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
    expect(fs.readFileSync).not.toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).toHaveBeenCalled();
  });

  it.each(['ENOENT', 'EPERM'])(
    'treats %s during cache read as a cache miss on Windows',
    async code => {
      const transformConfig: Config.ProjectConfig = {
        ...config,
        transform: [['\\.js$', 'test_preprocessor', {}]],
      };
      const firstTransformer = await createScriptTransformer(transformConfig);
      const {code: transformedCode} = firstTransformer.transform(
        '/fruits/banana.js',
        getCoverageOptions(),
      );
      const cachePath = getCachePath(mockFs, config);
      const mockFsCopy = mockFs;
      reset();
      mockFs = mockFsCopy;

      const readMockFile = jest
        .mocked(fs.readFileSync)
        .getMockImplementation()!;
      jest.mocked(fs.readFileSync).mockImplementation((path, options) => {
        if (path === cachePath) {
          throw Object.assign(new Error(code), {code});
        }
        return readMockFile(path, options);
      });
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', {value: 'win32'});

      try {
        const scriptTransformer =
          await createScriptTransformer(transformConfig);
        const result = scriptTransformer.transform(
          '/fruits/banana.js',
          getCoverageOptions(),
        );

        expect(fs.readFileSync).toHaveBeenCalledWith(cachePath, 'utf8');
        expect(result.code).toBe(transformedCode);
        expect(writeFileAtomic.default).toHaveBeenCalledTimes(1);
        expect(fs.unlinkSync).not.toHaveBeenCalled();
      } finally {
        Object.defineProperty(process, 'platform', {value: originalPlatform});
      }
    },
  );

  it('in async mode, reads values from the cache', async () => {
    const transformConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    };
    let scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    const cachePath = getCachePath(mockFs, config);
    expect(writeFileAtomic.default).toHaveBeenCalled();
    expect(jest.mocked(writeFileAtomic.default).mock.calls[0][0]).toBe(
      cachePath,
    );

    // Cache the state in `mockFsCopy`
    const mockFsCopy = mockFs;
    jest.resetModules();
    reset();

    // Restore the cached fs
    mockFs = mockFsCopy;
    scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
    expect(fs.readFileSync).toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).not.toHaveBeenCalled();

    // Don't read from the cache when `config.cache` is false.
    jest.resetModules();
    reset();
    mockFs = mockFsCopy;
    transformConfig.cache = false;
    scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
    expect(fs.readFileSync).not.toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).toHaveBeenCalled();
  });

  it('reads values from the cache when using async preprocessor', async () => {
    const transformConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'test_async_preprocessor', {}]],
    };
    let scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    const cachePath = getCachePath(mockFs, config);
    expect(writeFileAtomic.default).toHaveBeenCalled();
    expect(jest.mocked(writeFileAtomic.default).mock.calls[0][0]).toBe(
      cachePath,
    );

    // Cache the state in `mockFsCopy`
    const mockFsCopy = mockFs;
    jest.resetModules();
    reset();

    // Restore the cached fs
    mockFs = mockFsCopy;
    scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
    expect(fs.readFileSync).toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).not.toHaveBeenCalled();

    // Don't read from the cache when `config.cache` is false.
    jest.resetModules();
    reset();
    mockFs = mockFsCopy;
    transformConfig.cache = false;
    scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
    expect(fs.readFileSync).not.toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).toHaveBeenCalled();
  });

  it('reads values from the cache when the file contains colons', async () => {
    const transformConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    };
    let scriptTransformer = await createScriptTransformer(transformConfig);
    scriptTransformer.transform(
      '/fruits/banana:colon.js',
      getCoverageOptions(),
    );

    const cachePath = getCachePath(mockFs, config);
    expect(writeFileAtomic.default).toHaveBeenCalled();
    expect(jest.mocked(writeFileAtomic.default).mock.calls[0][0]).toBe(
      cachePath,
    );

    // Cache the state in `mockFsCopy`
    const mockFsCopy = mockFs;
    jest.resetModules();
    reset();

    // Restore the cached fs
    mockFs = mockFsCopy;
    scriptTransformer = await createScriptTransformer(transformConfig);
    scriptTransformer.transform(
      '/fruits/banana:colon.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync).toHaveBeenCalledWith(
      '/fruits/banana:colon.js',
      'utf8',
    );
    expect(fs.readFileSync).toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).not.toHaveBeenCalled();
  });

  it('in async mode, reads values from the cache when the file contains colons', async () => {
    const transformConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    };
    let scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana:colon.js',
      getCoverageOptions(),
    );

    const cachePath = getCachePath(mockFs, config);
    expect(writeFileAtomic.default).toHaveBeenCalled();
    expect(jest.mocked(writeFileAtomic.default).mock.calls[0][0]).toBe(
      cachePath,
    );

    // Cache the state in `mockFsCopy`
    const mockFsCopy = mockFs;
    jest.resetModules();
    reset();

    // Restore the cached fs
    mockFs = mockFsCopy;
    scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana:colon.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync).toHaveBeenCalledWith(
      '/fruits/banana:colon.js',
      'utf8',
    );
    expect(fs.readFileSync).toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).not.toHaveBeenCalled();
  });

  it('with async preprocessor, reads values from the cache when the file contains colons', async () => {
    const transformConfig: Config.ProjectConfig = {
      ...config,
      transform: [['\\.js$', 'test_async_preprocessor', {}]],
    };
    let scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana:colon.js',
      getCoverageOptions(),
    );

    const cachePath = getCachePath(mockFs, config);
    expect(writeFileAtomic.default).toHaveBeenCalled();
    expect(jest.mocked(writeFileAtomic.default).mock.calls[0][0]).toBe(
      cachePath,
    );

    // Cache the state in `mockFsCopy`
    const mockFsCopy = mockFs;
    jest.resetModules();
    reset();

    // Restore the cached fs
    mockFs = mockFsCopy;
    scriptTransformer = await createScriptTransformer(transformConfig);
    await scriptTransformer.transformAsync(
      '/fruits/banana:colon.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync).toHaveBeenCalledWith(
      '/fruits/banana:colon.js',
      'utf8',
    );
    expect(fs.readFileSync).toHaveBeenCalledWith(cachePath, 'utf8');
    expect(writeFileAtomic.default).not.toHaveBeenCalled();
  });

  it('should reuse the value from in-memory cache which is set by custom transformer', async () => {
    const cacheFS = new Map<string, string>();
    const testPreprocessor =
      require('cache_fs_preprocessor') as SyncTransformer;
    const scriptTransformer = await createScriptTransformer(
      {
        ...config,
        transform: [['\\.js$', 'cache_fs_preprocessor', {}]],
      },
      cacheFS,
    );
    const fileName1 = '/fruits/banana.js';
    const fileName2 = '/fruits/kiwi.js';

    scriptTransformer.transform(fileName1, getCoverageOptions());

    cacheFS.set(fileName2, 'foo');

    scriptTransformer.transform(fileName2, getCoverageOptions());

    mockInvariant(testPreprocessor.getCacheKey != null);

    expect(
      jest.mocked(testPreprocessor.getCacheKey).mock.calls[0][2].cacheFS,
    ).toBeDefined();
    expect(
      jest.mocked(testPreprocessor.process).mock.calls[0][2].cacheFS,
    ).toBeDefined();
    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith(fileName1, 'utf8');
  });

  it('in async mode, should reuse the value from in-memory cache which is set by custom preprocessor', async () => {
    const cacheFS = new Map<string, string>();
    const testPreprocessor =
      require('cache_fs_preprocessor') as SyncTransformer;
    const scriptTransformer = await createScriptTransformer(
      {
        ...config,
        transform: [['\\.js$', 'cache_fs_preprocessor', {}]],
      },
      cacheFS,
    );
    const fileName1 = '/fruits/banana.js';
    const fileName2 = '/fruits/kiwi.js';

    await scriptTransformer.transformAsync(fileName1, getCoverageOptions());

    cacheFS.set(fileName2, 'foo');

    await scriptTransformer.transformAsync(fileName2, getCoverageOptions());

    mockInvariant(testPreprocessor.getCacheKey != null);

    expect(
      jest.mocked(testPreprocessor.getCacheKey).mock.calls[0][2].cacheFS,
    ).toBeDefined();
    expect(
      jest.mocked(testPreprocessor.process).mock.calls[0][2].cacheFS,
    ).toBeDefined();
    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith(fileName1, 'utf8');
  });

  it('should reuse the value from in-memory cache which is set by custom async preprocessor', async () => {
    const cacheFS = new Map<string, string>();
    const testPreprocessor =
      require('cache_fs_async_preprocessor') as AsyncTransformer;
    const scriptTransformer = await createScriptTransformer(
      {
        ...config,
        transform: [['\\.js$', 'cache_fs_async_preprocessor', {}]],
      },
      cacheFS,
    );
    const fileName1 = '/fruits/banana.js';
    const fileName2 = '/fruits/kiwi.js';

    await scriptTransformer.transformAsync(fileName1, getCoverageOptions());

    cacheFS.set(fileName2, 'foo');

    await scriptTransformer.transformAsync(fileName2, getCoverageOptions());

    mockInvariant(testPreprocessor.getCacheKeyAsync != null);

    expect(
      jest.mocked(testPreprocessor.getCacheKeyAsync).mock.calls[0][2].cacheFS,
    ).toBeDefined();
    expect(
      jest.mocked(testPreprocessor.processAsync).mock.calls[0][2].cacheFS,
    ).toBeDefined();
    expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync).toHaveBeenCalledWith(fileName1, 'utf8');
  });

  it.each(['transform', 'transformAsync'] as const)(
    'keeps only the latest version of an edited file in memory with `%s`',
    async method => {
      const statSync = jest.mocked(fs.statSync);
      const originalStat = statSync.getMockImplementation()!;
      const filename = '/fruits/banana.js';
      const saveFile = (content: string, mtime: number) => {
        mockFs[filename] = content;
        statSync.mockImplementation(
          () => ({isFile: () => true, mtime: new Date(mtime)}) as fs.Stats,
        );
      };
      // Each run of a long-lived process gets a new transformer.
      const transformInNewRun = async () => {
        const scriptTransformer = await createScriptTransformer({
          ...config,
          cache: false,
        });
        return scriptTransformer[method](filename, getCoverageOptions());
      };

      try {
        saveFile('module.exports = "first";', 1);
        const first = await transformInNewRun();
        expect(first.code).toContain('"first"');
        expect(await transformInNewRun()).toBe(first);

        saveFile('module.exports = "second";', 2);
        const second = await transformInNewRun();
        expect(second.code).toContain('"second"');
        expect(await transformInNewRun()).toBe(second);

        saveFile('module.exports = "first";', 1);
        const restored = await transformInNewRun();
        expect(restored.code).toContain('"first"');
        expect(restored).not.toBe(first);
      } finally {
        statSync.mockImplementation(originalStat);
      }
    },
  );

  // Guards the separator in the cache key, which no longer contains the mtime.
  it('does not mix up an instrumented file with one named like its cache key', async () => {
    mockFs['/fruits/banana.js_instrumented'] = 'module.exports = "other";';
    const scriptTransformer = await createScriptTransformer(config);

    scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );
    const other = scriptTransformer.transform(
      '/fruits/banana.js_instrumented',
      getCoverageOptions(),
    );

    expect(other.code).toContain('"other"');
  });

  it('does not reuse the in-memory cache between different projects', async () => {
    const scriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    });

    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());

    const anotherScriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'css-preprocessor', {}]],
    });

    anotherScriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
  });

  it('async mode does not reuse the in-memory cache between different projects', async () => {
    const scriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    });

    await scriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    const anotherScriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'css-preprocessor', {}]],
    });

    await anotherScriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
  });

  it('regardless of sync/async, does not reuse the in-memory cache between different projects', async () => {
    const scriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    });

    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());

    const anotherScriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'css-preprocessor', {}]],
    });

    await anotherScriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    const yetAnotherScriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    });
    yetAnotherScriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    const fruityScriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'test_async_preprocessor', {}]],
    });
    await fruityScriptTransformer.transformAsync(
      '/fruits/banana.js',
      getCoverageOptions(),
    );

    expect(fs.readFileSync).toHaveBeenCalledTimes(4);
    expect(fs.readFileSync).toHaveBeenCalledWith('/fruits/banana.js', 'utf8');
  });

  describe('canTransformSync', () => {
    it('returns true when no transform is configured', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [],
      });

      expect(scriptTransformer.canTransformSync('/fruits/banana.js')).toBe(
        true,
      );
    });

    it('returns true for a sync transformer', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [['\\.js$', 'test_preprocessor', {}]],
      });

      expect(scriptTransformer.canTransformSync('/fruits/banana.js')).toBe(
        true,
      );
    });

    it('returns false for an async-only transformer', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [
          ['\\.js$', 'skipped-required-props-preprocessor-only-async', {}],
        ],
      });

      expect(scriptTransformer.canTransformSync('/fruits/banana.js')).toBe(
        false,
      );
    });

    it('returns true when transform is configured but no pattern matches the file', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [['\\.ts$', 'test_preprocessor', {}]],
      });

      expect(scriptTransformer.canTransformSync('/fruits/banana.js')).toBe(
        true,
      );
    });

    it('returns true for ignored paths even when an async transformer matches', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [
          ['\\.js$', 'skipped-required-props-preprocessor-only-async', {}],
        ],
      });

      expect(scriptTransformer.canTransformSync('/node_modules/react.js')).toBe(
        true,
      );
    });
  });

  it('preload transformer when using `createScriptTransformer`', async () => {
    const scriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'test_preprocessor', {}]],
    });

    // @ts-expect-error - private property
    expect(scriptTransformer._transformCache.entries().toArray()).toEqual([
      ['\\.js$test_preprocessor', expect.any(Object)],
    ]);
  });

  it.each([
    ['outside `rootDir`', '/fruits/banana.js', {rootDir: '/styles'}],
    [
      'below a `node_modules` folder',
      '/node_modules/react.js',
      {coveragePathIgnorePatterns: []},
    ],
  ])('instruments a file %s', async (_placement, filename, overrides) => {
    const scriptTransformer = await createScriptTransformer({
      ...config,
      ...overrides,
    });

    const result = scriptTransformer.transform(
      filename,
      getCoverageOptions({collectCoverage: true}),
    );

    expect(result.code).toContain('cov_');
  });

  describe('source map path of code read from the cache', () => {
    const transformOptions = {
      instrument: false,
      supportsDynamicImport: false,
      supportsExportNamespaceFrom: false,
      supportsStaticESM: false,
      supportsTopLevelAwait: false,
    };

    async function transformTwice(map: FixedRawSourceMap | null) {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [['\\.js$', 'preprocessor-with-sourcemaps', {}]],
      });
      jest
        .mocked(
          (require('preprocessor-with-sourcemaps') as SyncTransformer).process,
        )
        .mockReturnValue({code: 'content', map});

      const written = scriptTransformer.transformSource(
        '/fruits/banana.js',
        'banana',
        transformOptions,
      );
      const read = scriptTransformer.transformSource(
        '/fruits/banana.js',
        'banana',
        transformOptions,
      );

      return {read, written};
    }

    it('is null when the transformer gave no map', async () => {
      const {read} = await transformTwice(null);

      expect(read.sourceMapPath).toBeNull();
    });

    it('is the path of the map the transformer gave', async () => {
      const {read, written} = await transformTwice({
        mappings: ';AAAA',
        names: [],
        sources: ['banana.js'],
        version: 3,
      });

      expect(read.sourceMapPath).toBe(written.sourceMapPath);
      expect(mockFs[read.sourceMapPath!]).toContain('"mappings":";AAAA"');
    });
  });

  it('keeps instrumented code apart from plain code a transformer gave one cache key', async () => {
    const scriptTransformer = await createScriptTransformer({
      ...config,
      transform: [['\\.js$', 'cache_fs_preprocessor', {}]],
    });

    scriptTransformer.transform('/fruits/banana.js', getCoverageOptions());
    const instrumented = scriptTransformer.transform(
      '/fruits/banana.js',
      getCoverageOptions({collectCoverage: true}),
    );

    expect(instrumented.code).toContain('cov_');
  });

  describe('real paths', () => {
    let directory: string;
    let nativePath: typeof import('path');

    beforeEach(() => {
      nativePath = jest.requireActual<typeof import('path')>('path');
      jest.doMock('path', () => nativePath);
      reset();

      directory = fs.realpathSync.native(
        fs.mkdtempSync(nativePath.join(tmpdir(), 'jest-transform-real-paths-')),
      );
      for (const packageName of ['first', 'second']) {
        fs.mkdirSync(nativePath.join(directory, packageName));
        fs.copyFileSync(
          __filename,
          nativePath.join(directory, packageName, 'index.js'),
        );
      }
      // `junction` works on Windows without elevated privileges.
      fs.symlinkSync(
        nativePath.join(directory, 'first'),
        nativePath.join(directory, 'linked-directory'),
        'junction',
      );
      config = {
        ...config,
        cache: false,
        transform: [['\\.js$', 'passthrough-preprocessor', {}]],
      };
    });

    afterEach(() => {
      jest.doMock('path', () => nativePath.posix);
      fs.rmSync(directory, {recursive: true});
    });

    const getTransformedPaths = async (filename: string) => {
      const process = jest.mocked(
        (require('passthrough-preprocessor') as SyncTransformer).process,
      );
      process.mockClear();
      process.mockReturnValue({code: ''});
      const scriptTransformer = await createScriptTransformer(config);
      const options = getTransformOptions(false);

      scriptTransformer.transformSource(filename, '', options);
      await scriptTransformer.transformSourceAsync(filename, '', options);

      return process.mock.calls.map(([, transformedPath]) => transformedPath);
    };

    // Windows only lets privileged users create file symlinks.
    (process.platform === 'win32' ? it.skip : it)(
      'gives the transformer the real path of a symlinked file',
      async () => {
        const realFilename = nativePath.join(directory, 'first', 'index.js');
        const link = nativePath.join(directory, 'linked-file.js');
        fs.symlinkSync(realFilename, link);

        expect(await getTransformedPaths(link)).toEqual([
          realFilename,
          realFilename,
        ]);
      },
    );

    it.each([
      {execArgv: [], expectedDirectory: 'first'},
      {
        execArgv: ['--preserve-symlinks'],
        expectedDirectory: 'linked-directory',
      },
    ])(
      'gives the transformer a path in $expectedDirectory for a file in a symlinked directory with $execArgv',
      async ({execArgv, expectedDirectory}) => {
        const replacedExecArgv = jest.replaceProperty(
          process,
          'execArgv',
          execArgv,
        );

        try {
          const expected = nativePath.join(
            directory,
            expectedDirectory,
            'index.js',
          );

          expect(
            await getTransformedPaths(
              nativePath.join(directory, 'linked-directory', 'index.js'),
            ),
          ).toEqual([expected, expected]);
        } finally {
          replacedExecArgv.restore();
        }
      },
    );

    it('follows a directory link that changed since an earlier transformer', async () => {
      const link = nativePath.join(directory, 'linked-directory');
      const filename = nativePath.join(link, 'index.js');
      const realFilename = nativePath.join(directory, 'second', 'index.js');
      await getTransformedPaths(filename);

      fs.renameSync(link, nativePath.join(directory, 'earlier-link'));
      fs.symlinkSync(nativePath.join(directory, 'second'), link, 'junction');

      expect(await getTransformedPaths(filename)).toEqual([
        realFilename,
        realFilename,
      ]);
    });

    (isCaseInsensitive(tmpdir()) ? it : it.skip)(
      'keeps the case of the file name as given',
      async () => {
        const filename = nativePath.join(directory, 'first', 'Index.js');

        expect(await getTransformedPaths(filename)).toEqual([
          filename,
          filename,
        ]);
      },
    );
  });

  describe('caller support flags', () => {
    const esmOptions = {...getCoverageOptions(), supportsStaticESM: true};
    const cjsOptions = {...getCoverageOptions(), supportsStaticESM: false};

    // The same file is transformed twice — as CJS and as ESM — and a transformer
    // that reads the flag emits different code for each.
    const configWithFlagReader = () => ({
      ...config,
      transform: [
        ['\\.js$', 'passthrough-preprocessor', {}] as [string, string, unknown],
      ],
    });

    beforeEach(() => {
      jest
        .mocked(
          (require('passthrough-preprocessor') as SyncTransformer).process,
        )
        .mockImplementation((sourceText, sourcePath, options) => ({
          code: options.supportsStaticESM
            ? 'export default 1;'
            : 'module.exports = 1;',
        }));
    });

    it('separates the in-memory entries of one file transformed two ways', async () => {
      const scriptTransformer = await createScriptTransformer(
        configWithFlagReader(),
      );

      expect(
        scriptTransformer.transform('/fruits/banana.js', cjsOptions).code,
      ).toBe('module.exports = 1;');
      expect(
        scriptTransformer.transform('/fruits/banana.js', esmOptions).code,
      ).toBe('export default 1;');
    });

    it('separates their cache files', async () => {
      const scriptTransformer = await createScriptTransformer(
        configWithFlagReader(),
      );

      scriptTransformer.transform('/fruits/banana.js', cjsOptions);
      scriptTransformer.transform('/fruits/banana.js', esmOptions);

      const written = jest
        .mocked(writeFileAtomic.default)
        .mock.calls.map(([filePath]) => filePath);

      expect(new Set(written).size).toBe(2);
    });
  });

  describe('type stripping', () => {
    beforeEach(() => {
      mockFs['/fruits/durian.ts'] =
        'const weight: number = 3;\nmodule.exports = weight;';
      mockFs['/fruits/durian.tsx'] = 'const node = <div />;';
      mockFs['/fruits/lychee.ts'] =
        'enum Size { Small }\nmodule.exports = Size;';
      mockFs['/node_modules/papaya.ts'] = 'const weight: number = 4;';
    });

    it('erases types when no transformer claims the file', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [],
      });

      expect(
        scriptTransformer.transform('/fruits/durian.ts', getCoverageOptions())
          .code,
      ).toBe('const weight         = 3;\nmodule.exports = weight;');
    });

    it('preserves positions rather than emitting a source map', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [],
      });

      const result = scriptTransformer.transform(
        '/fruits/durian.ts',
        getCoverageOptions(),
      );

      expect(result.sourceMapPath).toBeNull();
      expect(result.code.split('\n', 1)[0]).toHaveLength(
        mockFs['/fruits/durian.ts'].split('\n', 1)[0].length,
      );
    });

    it('leaves `.tsx` alone, since strip-only cannot parse JSX', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [],
      });

      expect(
        scriptTransformer.transform('/fruits/durian.tsx', getCoverageOptions())
          .code,
      ).toBe(mockFs['/fruits/durian.tsx']);
    });

    it('leaves the file alone when a transformer claims it', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [['\\.ts$', 'passthrough-preprocessor', {}]],
      });
      jest
        .mocked(
          (require('passthrough-preprocessor') as SyncTransformer).process,
        )
        .mockImplementation(sourceText => ({code: sourceText}));

      expect(
        scriptTransformer.transform('/fruits/durian.ts', getCoverageOptions())
          .code,
      ).toBe(mockFs['/fruits/durian.ts']);
    });

    it('honours `transformIgnorePatterns`, like Node refusing `node_modules`', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [],
      });

      expect(
        scriptTransformer.transform(
          '/node_modules/papaya.ts',
          getCoverageOptions(),
        ).code,
      ).toBe(mockFs['/node_modules/papaya.ts']);
    });

    it('points at a real transformer for TypeScript that needs code generation', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [],
      });

      expect(() =>
        scriptTransformer.transform('/fruits/lychee.ts', getCoverageOptions()),
      ).toThrow('@babel/preset-typescript');
    });

    it('keys the cache on the Node version, whose output is not stable', async () => {
      const scriptTransformer = await createScriptTransformer({
        ...config,
        transform: [],
      });
      const content = mockFs['/fruits/durian.ts'];
      const options = getTransformOptions(false);

      scriptTransformer.transformSource('/fruits/durian.ts', content, options);

      const realVersion = process.version;
      // `process.version` is read-only, so `jest.replaceProperty` cannot restore it.
      Object.defineProperty(process, 'version', {
        configurable: true,
        value: 'v99.0.0',
      });
      try {
        scriptTransformer.transformSource(
          '/fruits/durian.ts',
          content,
          options,
        );
      } finally {
        Object.defineProperty(process, 'version', {
          configurable: true,
          value: realVersion,
        });
      }

      const written = jest
        .mocked(writeFileAtomic.default)
        .mock.calls.map(([filePath]) => filePath);

      expect(new Set(written).size).toBe(2);
    });

    it('keys the cache on whether types were stripped', async () => {
      const content = mockFs['/fruits/durian.ts'];
      const options = getTransformOptions(false);

      const stripping = await createScriptTransformer({
        ...config,
        transform: [],
      });
      stripping.transformSource('/fruits/durian.ts', content, options);
      const [[strippedPath]] = jest.mocked(writeFileAtomic.default).mock.calls;

      // Stand in for a Node version too old to strip types, which may well be
      // reading the same cache directory.
      jest.resetModules();
      jest.doMock('../stripTypeScriptTypes', () => ({
        ...jest.requireActual<typeof import('../stripTypeScriptTypes')>(
          '../stripTypeScriptTypes',
        ),
        canStripTypes: () => false,
      }));

      try {
        const passingThrough = await (
          require('../ScriptTransformer') as typeof import('../ScriptTransformer')
        ).createScriptTransformer({...config, transform: []});
        passingThrough.transformSource('/fruits/durian.ts', content, options);

        const written = jest
          .mocked(
            (
              require('../writeFileAtomic') as typeof import('../writeFileAtomic')
            ).default,
          )
          .mock.calls.map(([filePath]) => filePath);

        // An empty list would mean it read the stripped file back out of the cache.
        expect(written).toHaveLength(1);
        expect(written[0]).not.toBe(strippedPath);
      } finally {
        jest.dontMock('../stripTypeScriptTypes');
      }
    });
  });
});

function isCaseInsensitive(parentDirectory: string): boolean {
  const {lstatSync, mkdtempSync, rmdirSync} =
    jest.requireActual<typeof import('fs')>('fs');
  const probe = mkdtempSync(`${parentDirectory}/jest-transform-case-`);
  const swappedCase = probe.replace(
    'jest-transform-case-',
    'JEST-TRANSFORM-CASE-',
  );

  try {
    return lstatSync(swappedCase, {throwIfNoEntry: false}) != null;
  } finally {
    rmdirSync(probe);
  }
}

function getTransformOptions(instrument: boolean): ReducedTransformOptions {
  return {
    instrument,
    supportsDynamicImport: false,
    supportsExportNamespaceFrom: false,
    supportsStaticESM: false,
    supportsTopLevelAwait: false,
  };
}

function getCoverageOptions(
  overrides: Partial<ShouldInstrumentOptions> = {},
): Options {
  const globalConfig = makeGlobalConfig(overrides);

  return {
    collectCoverage: globalConfig.collectCoverage,
    collectCoverageFrom: globalConfig.collectCoverageFrom,
    coverageProvider: globalConfig.coverageProvider,
    supportsDynamicImport: false,
    supportsExportNamespaceFrom: false,
    supportsStaticESM: false,
    supportsTopLevelAwait: false,
  };
}

function mockInvariant(subject: boolean): asserts subject {
  if (subject == null) {
    throw new Error('Went boom');
  }
}
