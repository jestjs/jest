/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {EventEmitter} from 'node:events';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';
import type {CoverageInstrumenter} from 'collect-v8-coverage';
import {makeProjectConfig} from '@jest/test-utils';
import type {ShouldInstrumentOptions, TransformResult} from '@jest/transform';
import type {TransformCache} from '../TransformCache';
import {ChildProcessCoverage} from '../ChildProcessCoverage';
import {V8CoverageCollector} from '../V8CoverageCollector';

function makeTransformCache(): {
  cache: TransformCache;
  entries: Map<string, TransformResult>;
} {
  const entries = new Map<string, TransformResult>();
  return {
    cache: {getEntries: () => entries} as unknown as TransformCache,
    entries,
  };
}

const rootDir = path.resolve('/root');
const insidePath = path.join(rootDir, 'a.js');
const insideUrl = pathToFileURL(insidePath).href;
const outsidePath = path.resolve('/elsewhere', 'x.js');
const outsideUrl = pathToFileURL(outsidePath).href;

const mockStartInstrumenting: jest.MockedFunction<
  CoverageInstrumenter['startInstrumenting']
> = jest.fn();
const mockStopInstrumenting: jest.MockedFunction<
  CoverageInstrumenter['stopInstrumenting']
> = jest.fn();

const mockSession = new EventEmitter();

jest.mock('collect-v8-coverage', () => ({
  CoverageInstrumenter: jest.fn().mockImplementation(() => ({
    session: mockSession,
    startInstrumenting: mockStartInstrumenting,
    stopInstrumenting: mockStopInstrumenting,
  })),
}));

const config = makeProjectConfig({rootDir});

const v8Options: ShouldInstrumentOptions = {
  collectCoverage: true,
  collectCoverageFrom: [],
  coverageProvider: 'v8',
};

const noCoverageOptions: ShouldInstrumentOptions = {
  collectCoverage: false,
  collectCoverageFrom: [],
  coverageProvider: 'v8',
};

const babelOptions: ShouldInstrumentOptions = {
  collectCoverage: true,
  collectCoverageFrom: [],
  coverageProvider: 'babel',
};

const transform = (code: string): TransformResult => ({
  code,
  originalCode: code,
  sourceMapPath: null,
});

beforeEach(() => {
  mockStartInstrumenting.mockReset();
  mockStopInstrumenting.mockReset();
});

describe('V8CoverageCollector', () => {
  test('start() initializes the instrumenter and an empty sources map', async () => {
    const {cache} = makeTransformCache();
    const collector = new V8CoverageCollector(v8Options, config, cache);
    await collector.start();

    expect(mockStartInstrumenting).toHaveBeenCalledTimes(1);
  });

  test('stop() pulls transforms from the TransformCache into sources', async () => {
    mockStopInstrumenting.mockResolvedValue([]);
    const {cache, entries} = makeTransformCache();
    entries.set(insidePath, transform('a'));
    const collector = new V8CoverageCollector(v8Options, config, cache);
    await collector.start();
    await collector.stop();

    expect(mockStopInstrumenting).toHaveBeenCalledTimes(1);
  });

  test('stop() throws if start() was not called first', async () => {
    const {cache} = makeTransformCache();
    const collector = new V8CoverageCollector(v8Options, config, cache);
    await expect(collector.stop()).rejects.toThrow(
      'You need to call `collectV8Coverage` first.',
    );
  });

  test('getResult() throws if stop() was not called first', () => {
    const {cache} = makeTransformCache();
    const collector = new V8CoverageCollector(v8Options, config, cache);
    expect(() => collector.getResult()).toThrow(
      'You need to call `stopCollectingV8Coverage` first.',
    );
  });

  test('getResult() filters file:// URLs under rootDir and attaches transforms', async () => {
    mockStopInstrumenting.mockResolvedValue([
      // outside rootDir - filtered out
      {functions: [], scriptId: '1', url: outsideUrl},
      // not file:// - filtered out
      {functions: [], scriptId: '2', url: 'node:internal/foo'},
      // inside rootDir - kept
      {functions: [], scriptId: '3', url: insideUrl},
    ]);

    const {cache, entries} = makeTransformCache();
    const inside = transform('a');
    entries.set(insidePath, inside);
    const collector = new V8CoverageCollector(v8Options, config, cache);
    await collector.start();
    await collector.stop();

    const result = collector.getResult();
    expect(result).toHaveLength(1);
    expect(result[0].result.url).toBe(insidePath);
    expect(result[0].codeTransformResult).toBe(inside);
  });

  test('getResult() leaves out files that were not loaded, unless forced', async () => {
    const urls = ['loaded', 'other', 'forced'].map(
      name => pathToFileURL(path.join(rootDir, `${name}.js`)).href,
    );
    mockStopInstrumenting.mockResolvedValue(
      urls.map((url, index) => ({
        functions: [],
        scriptId: String(index),
        url,
      })),
    );
    const {cache, entries} = makeTransformCache();
    const loaded = transform('loaded');
    entries.set(path.join(rootDir, 'loaded.js'), loaded);
    const collector = new V8CoverageCollector(
      v8Options,
      makeProjectConfig({forceCoverageMatch: ['**/forced.js'], rootDir}),
      cache,
    );
    await collector.start();
    await collector.stop();

    expect(
      collector
        .getResult()
        .map(({codeTransformResult, result}) => [
          path.basename(result.url),
          codeTransformResult,
        ]),
    ).toEqual([
      ['loaded.js', loaded],
      ['forced.js', undefined],
    ]);
  });

  test('getResult() leaves out wasm files', async () => {
    const wasmPath = path.join(rootDir, 'add.wasm');
    mockStopInstrumenting.mockResolvedValue([
      {
        functions: [],
        scriptId: '1',
        url: pathToFileURL(wasmPath).href,
      },
      {functions: [], scriptId: '2', url: insideUrl},
    ]);

    const {cache, entries} = makeTransformCache();
    entries.set(insidePath, transform('a'));
    entries.set(wasmPath, transform('a'));
    const collector = new V8CoverageCollector(v8Options, config, cache);
    await collector.start();
    await collector.stop();

    expect(collector.getResult().map(({result}) => result.url)).toEqual([
      insidePath,
    ]);
  });

  test('getResult() leaves out scripts loaded outside the sandbox before and during collection', async () => {
    const loadScript = (scriptId: string, isDefault: boolean) => {
      mockSession.emit('Debugger.scriptParsed', {
        params: {executionContextAuxData: {isDefault}, scriptId},
      });
    };
    mockStartInstrumenting.mockImplementation(async () => {
      loadScript('1', true);
      loadScript('2', false);
    });
    mockStopInstrumenting.mockResolvedValue(
      ['1', '2', '3', '4'].map(scriptId => ({
        functions: [],
        scriptId,
        url: insideUrl,
      })),
    );

    const {cache, entries} = makeTransformCache();
    entries.set(insidePath, transform('a'));
    const collector = new V8CoverageCollector(v8Options, config, cache);
    await collector.start();
    loadScript('3', true);
    loadScript('4', false);
    await collector.stop();

    expect(collector.getResult().map(({result}) => result.scriptId)).toEqual([
      '2',
      '4',
    ]);
  });

  test('snapshotTransforms() preserves entries across a TransformCache reset', async () => {
    mockStopInstrumenting.mockResolvedValue([
      {functions: [], scriptId: '3', url: insideUrl},
    ]);
    const {cache, entries} = makeTransformCache();
    const inside = transform('a');
    entries.set(insidePath, inside);

    const collector = new V8CoverageCollector(v8Options, config, cache);
    await collector.start();

    // Snapshot before the cache is cleared - this is the resetModules order.
    collector.snapshotTransforms();
    entries.clear();

    await collector.stop();
    const result = collector.getResult();
    expect(result[0].codeTransformResult).toBe(inside);
  });

  test('snapshotTransforms() is a no-op when not collecting (start never called)', () => {
    const {cache, entries} = makeTransformCache();
    entries.set(insidePath, transform('a'));
    const collector = new V8CoverageCollector(v8Options, config, cache);
    expect(() => collector.snapshotTransforms()).not.toThrow();
  });

  test('snapshotTransforms() is a no-op when coverage is disabled', async () => {
    mockStopInstrumenting.mockResolvedValue([
      {functions: [], scriptId: '3', url: insideUrl},
    ]);
    const {cache, entries} = makeTransformCache();
    entries.set(insidePath, transform('snapshot'));
    const collector = new V8CoverageCollector(noCoverageOptions, config, cache);
    await collector.start();
    collector.snapshotTransforms();
    entries.clear();
    await collector.stop();

    // shouldInstrument returns false when coverage is off, so the row is
    // filtered out entirely.
    expect(collector.getResult()).toEqual([]);
  });

  test('snapshotTransforms() is a no-op for non-v8 providers', async () => {
    mockStopInstrumenting.mockResolvedValue([
      {functions: [], scriptId: '3', url: insideUrl},
    ]);
    const {cache, entries} = makeTransformCache();
    entries.set(insidePath, transform('snapshot'));
    const collector = new V8CoverageCollector(babelOptions, config, cache);
    await collector.start();
    collector.snapshotTransforms();
    entries.clear();
    await collector.stop();

    expect(collector.getResult()).toEqual([]);
  });

  test('getResult() uses globalRootDir to filter URLs when set', async () => {
    const globalRoot = path.resolve('/global-root');
    const projectRoot = path.join(globalRoot, 'packages', 'project-a');
    const filePath = path.join(globalRoot, 'packages', 'project-b', 'b.js');
    const fileUrl = pathToFileURL(filePath).href;
    const siblingPath = path.join(`${globalRoot}-sibling`, 'c.js');

    mockStopInstrumenting.mockResolvedValue([
      {functions: [], scriptId: '1', url: fileUrl},
      {functions: [], scriptId: '2', url: pathToFileURL(siblingPath).href},
    ]);

    const projectConfig = makeProjectConfig({rootDir: projectRoot});
    const optionsWithGlobalRoot: ShouldInstrumentOptions = {
      collectCoverage: true,
      collectCoverageFrom: [],
      coverageProvider: 'v8',
      globalRootDir: globalRoot,
    };

    const {cache, entries} = makeTransformCache();
    entries.set(filePath, transform('b'));
    entries.set(siblingPath, transform('c'));
    const collector = new V8CoverageCollector(
      optionsWithGlobalRoot,
      projectConfig,
      cache,
    );
    await collector.start();
    await collector.stop();

    const result = collector.getResult();
    expect(result).toHaveLength(1);
    expect(result[0].result.url).toBe(filePath);
  });

  test('getResult() falls back to config.rootDir when globalRootDir is not set', async () => {
    const siblingPath = path.join(`${rootDir}-sibling`, 'b.js');
    mockStopInstrumenting.mockResolvedValue([
      {functions: [], scriptId: '1', url: outsideUrl},
      {functions: [], scriptId: '2', url: pathToFileURL(siblingPath).href},
    ]);

    const {cache, entries} = makeTransformCache();
    entries.set(outsidePath, transform('x'));
    entries.set(siblingPath, transform('b'));
    const collector = new V8CoverageCollector(v8Options, config, cache);
    await collector.start();
    await collector.stop();

    expect(collector.getResult()).toHaveLength(0);
  });

  test('getResult() includes sibling files matched by collectCoverageFrom', async () => {
    const siblingPath = path.resolve(rootDir, '../root-shared/lib.js');
    const scriptPath = path.resolve(rootDir, '../root-shared/script.js');
    mockStopInstrumenting.mockResolvedValue([
      {functions: [], scriptId: '1', url: pathToFileURL(siblingPath).href},
      {functions: [], scriptId: '2', url: outsideUrl},
      {functions: [], scriptId: '3', url: pathToFileURL(scriptPath).href},
    ]);

    // A vm.Script can have coverage without a transform cache entry.
    const {cache, entries} = makeTransformCache();
    entries.set(siblingPath, transform('lib'));
    entries.set(outsidePath, transform('x'));
    const collector = new V8CoverageCollector(
      {...v8Options, collectCoverageFrom: ['../root-shared/*.js']},
      config,
      cache,
    );
    await collector.start();
    await collector.stop();

    expect(collector.getResult().map(({result}) => result.url)).toEqual([
      siblingPath,
      scriptPath,
    ]);
  });

  test.each([
    {collectCoverageFrom: ['!**/*.test.js'], forceCoverageMatch: []},
    {collectCoverageFrom: ['*.js'], forceCoverageMatch: ['**/*.js']},
  ])(
    'getResult() ignores unrelated V8 scripts with $collectCoverageFrom and forceCoverageMatch $forceCoverageMatch',
    async ({collectCoverageFrom, forceCoverageMatch}) => {
      const shared = path.resolve(rootDir, '../shared');
      const scriptPath = path.join(shared, 'script.js');
      const importedPath = path.resolve(rootDir, '../lib/imported.js');
      mockStopInstrumenting.mockResolvedValue([
        {functions: [], scriptId: '1', url: insideUrl},
        {functions: [], scriptId: '2', url: outsideUrl},
        {functions: [], scriptId: '3', url: pathToFileURL(scriptPath).href},
        {functions: [], scriptId: '4', url: pathToFileURL(importedPath).href},
      ]);

      const {cache, entries} = makeTransformCache();
      entries.set(importedPath, transform('imported'));
      const collector = new V8CoverageCollector(
        {...v8Options, collectCoverageFrom},
        makeProjectConfig({
          forceCoverageMatch,
          rootDir,
          roots: [rootDir, shared],
        }),
        cache,
      );
      await collector.start();
      await collector.stop();

      expect(collector.getResult().map(({result}) => result.url)).toEqual([
        insidePath,
        scriptPath,
        importedPath,
      ]);
    },
  );

  test('reset() drops the result, so getResult() reports it was never stopped', async () => {
    mockStopInstrumenting.mockResolvedValue([
      {functions: [], scriptId: '3', url: insideUrl},
    ]);
    const {cache, entries} = makeTransformCache();
    entries.set(insidePath, transform('a'));
    const collector = new V8CoverageCollector(v8Options, config, cache);
    await collector.start();
    await collector.stop();
    expect(collector.getResult()).toHaveLength(1);

    collector.reset();
    expect(() => collector.getResult()).toThrow(
      'You need to call `stopCollectingV8Coverage` first.',
    );
  });

  describe('child processes', () => {
    const mockStop = jest.spyOn(ChildProcessCoverage.prototype, 'stop');
    jest.spyOn(ChildProcessCoverage.prototype, 'start').mockReturnValue();

    afterAll(() => {
      jest.restoreAllMocks();
    });

    const getFilter = async (collectCoverageFrom: Array<string>) => {
      mockStop.mockReset().mockReturnValue([]);
      mockStopInstrumenting.mockResolvedValue([]);
      const {cache} = makeTransformCache();
      const collector = new V8CoverageCollector(
        {...v8Options, collectCoverageFrom},
        config,
        cache,
      );
      await collector.start();
      await collector.stop();
      return mockStop.mock.calls[0][0];
    };

    test('covers every file of the project without globs', async () => {
      const filter = await getFilter([]);
      expect(filter(insidePath)).toBe(true);
      expect(filter(outsidePath)).toBe(false);
    });

    test('covers files that match the globs, and others only if included', async () => {
      const excludesOnly = await getFilter(['!**/b.js']);
      expect(excludesOnly(insidePath)).toBe(true);
      expect(excludesOnly(path.join(rootDir, 'b.js'))).toBe(false);
      expect(excludesOnly(outsidePath)).toBe(false);

      const includesExternal = await getFilter(['../elsewhere/**']);
      expect(includesExternal(outsidePath)).toBe(true);
      expect(includesExternal(insidePath)).toBe(false);
    });

    test('getResult() adds their coverage', async () => {
      const childCoverage = {
        codeTransformResult: undefined,
        result: {functions: [], scriptId: '9', url: insidePath},
      };
      mockStop.mockReset().mockReturnValue([childCoverage]);
      mockStopInstrumenting.mockResolvedValue([]);
      const {cache} = makeTransformCache();
      const collector = new V8CoverageCollector(v8Options, config, cache);
      await collector.start();
      await collector.stop();
      expect(collector.getResult()).toEqual([childCoverage]);
    });
  });
});
