/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {
  ScriptTransformer,
  TransformResult,
  TransformationOptions,
} from '@jest/transform';
import type {FileCache} from '../FileCache';
import {TransformCache, type TransformOptions} from '../TransformCache';

const internalOptions: TransformOptions = {
  isInternalModule: true,
  supportsDynamicImport: false,
  supportsExportNamespaceFrom: false,
  supportsStaticESM: false,
  supportsTopLevelAwait: false,
};

const userOptions: TransformOptions = {
  ...internalOptions,
  isInternalModule: false,
};

function transformResult(
  code: string,
  sourceMapPath: string | null = null,
): TransformResult {
  return {code, originalCode: code, sourceMapPath};
}

function makeFixture(
  source = 'console.log("orig")',
  result: TransformResult = transformResult('console.log("transformed")'),
) {
  const readFile: jest.MockedFunction<FileCache['readFile']> = jest.fn(
    () => source,
  );
  const readInternalFile: jest.MockedFunction<FileCache['readInternalFile']> =
    jest.fn(() => source);
  const fileCache = {readFile, readInternalFile} as unknown as FileCache;

  const transform: jest.MockedFunction<ScriptTransformer['transform']> =
    jest.fn(() => result);
  const transformAsync: jest.MockedFunction<
    ScriptTransformer['transformAsync']
  > = jest.fn(async () => result);
  const transformJson: jest.MockedFunction<ScriptTransformer['transformJson']> =
    jest.fn(() => '{}');
  const scriptTransformer = {
    transform,
    transformAsync,
    transformJson,
  } as unknown as ScriptTransformer;

  const getOptions: jest.MockedFunction<
    (options: TransformOptions | undefined) => TransformationOptions
  > = jest.fn(
    options => ({...options!, collectCoverage: false}) as TransformationOptions,
  );

  const cache = new TransformCache(scriptTransformer, fileCache, getOptions);
  return {
    cache,
    fileCache,
    getOptions,
    readFile,
    readInternalFile,
    scriptTransformer,
    transform,
    transformAsync,
    transformJson,
  };
}

describe('TransformCache', () => {
  describe('transform', () => {
    test('reads source, transforms, caches the result, returns transformed code', () => {
      const {cache, transform} = makeFixture(
        'orig',
        transformResult('TRANSFORMED'),
      );
      expect(cache.transform('/a.js', userOptions)).toBe('TRANSFORMED');
      expect(transform).toHaveBeenCalledTimes(1);
      expect(cache.getCachedSource('/a.js')).toBe('TRANSFORMED');
    });

    test('skips transform for internal modules and returns raw source', () => {
      const {cache, readInternalFile, transform} = makeFixture('orig');
      expect(cache.transform('/a.js', internalOptions)).toBe('orig');
      expect(readInternalFile).toHaveBeenCalledWith('/a.js');
      expect(transform).not.toHaveBeenCalled();
      expect(cache.getCachedSource('/a.js')).toBeUndefined();
    });

    test('records sourceMapPath in the source-map registry', () => {
      const {cache} = makeFixture(
        'orig',
        transformResult('transformed', '/maps/a.js.map'),
      );
      cache.transform('/a.js', userOptions);
      expect(cache.getSourceMaps().get('/a.js')).toBe('/maps/a.js.map');
    });

    test('forwards options through getFullTransformationOptions', () => {
      const {cache, getOptions, transform} = makeFixture();
      cache.transform('/a.js', userOptions);
      expect(getOptions).toHaveBeenCalledWith(userOptions);
      expect(transform).toHaveBeenCalledWith(
        '/a.js',
        expect.objectContaining({collectCoverage: false}),
      );
    });
  });

  describe('transformAsync', () => {
    test('caches transformed code and exposes it via getCachedSource', async () => {
      const {cache, transformAsync} = makeFixture(
        'orig',
        transformResult('ASYNC'),
      );
      await expect(cache.transformAsync('/a.js', userOptions)).resolves.toBe(
        'ASYNC',
      );
      expect(transformAsync).toHaveBeenCalledTimes(1);
      expect(cache.getCachedSource('/a.js')).toBe('ASYNC');
    });

    test('skips transform for internal modules', async () => {
      const {cache, transformAsync} = makeFixture('orig');
      await expect(
        cache.transformAsync('/a.js', internalOptions),
      ).resolves.toBe('orig');
      expect(transformAsync).not.toHaveBeenCalled();
    });

    test('leaves reading the source to the transformer', async () => {
      const {cache, readFile, transformAsync} = makeFixture();
      await cache.transformAsync('/a.js', userOptions);
      expect(readFile).not.toHaveBeenCalled();
      expect(transformAsync).toHaveBeenCalledTimes(1);
      expect(transformAsync.mock.calls[0][2]).toBeUndefined();
    });
  });

  describe('getTransformTime', () => {
    // The cache keeps the original `performance.now`, so this can't mock it.
    const block = (milliseconds: number) => {
      const end = performance.now() + milliseconds;
      while (performance.now() < end);
    };
    const error = new Error('failed');

    test('adds up the transforms of source and JSON files', () => {
      const {cache, transform, transformJson} = makeFixture();
      expect(cache.getTransformTime()).toBe(0);

      transform.mockImplementation(() => {
        block(10);
        return transformResult('');
      });
      cache.transform('/file.js', userOptions);
      const afterSource = cache.getTransformTime();
      expect(afterSource).toBeGreaterThanOrEqual(10);

      block(50);
      expect(cache.getTransformTime()).toBe(afterSource);

      transformJson.mockImplementation(() => {
        block(10);
        return '{}';
      });
      cache.transformJson('/file.json', userOptions);
      expect(cache.getTransformTime()).toBeGreaterThanOrEqual(afterSource + 10);
    });

    test('counts the time of overlapping transforms once', async () => {
      const {cache, transformAsync} = makeFixture();
      const first = Promise.withResolvers<TransformResult>();
      const second = Promise.withResolvers<TransformResult>();
      transformAsync
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);

      const start = performance.now();
      const firstTransform = cache.transformAsync('/a.js', userOptions);
      block(10);
      const secondTransform = cache.transformAsync('/b.js', userOptions);
      block(10);
      first.resolve(transformResult(''));
      await firstTransform;
      expect(cache.getTransformTime()).toBe(0);
      block(10);
      second.resolve(transformResult(''));
      await secondTransform;

      expect(cache.getTransformTime()).toBeGreaterThanOrEqual(30);
      expect(cache.getTransformTime()).toBeLessThanOrEqual(
        performance.now() - start,
      );
    });

    test('keeps measuring after a transform fails', async () => {
      const {cache, transform, transformAsync} = makeFixture();
      transform.mockImplementationOnce(() => {
        throw error;
      });
      transformAsync.mockRejectedValueOnce(error);

      expect(() => cache.transform('/a.js', userOptions)).toThrow(error);
      await expect(cache.transformAsync('/a.js', userOptions)).rejects.toThrow(
        error,
      );
      const afterErrors = cache.getTransformTime();
      block(50);
      cache.transform('/b.js', userOptions);

      expect(cache.getTransformTime()).toBeGreaterThan(afterErrors);
      expect(cache.getTransformTime()).toBeLessThan(afterErrors + 50);
    });
  });

  describe('mutex', () => {
    test('hasMutex / awaitMutex / setMutex behave like a Map', async () => {
      const {cache} = makeFixture();
      expect(cache.hasMutex('/key')).toBe(false);

      const {promise: mutexPromise, resolve: resolveMutex} =
        Promise.withResolvers<void>();
      cache.setMutex('/key', mutexPromise);

      expect(cache.hasMutex('/key')).toBe(true);
      const awaited = cache.awaitMutex('/key');
      resolveMutex();
      await expect(awaited).resolves.toBeUndefined();
    });
  });

  describe('clear semantics', () => {
    // A stack formatted after a reset or a teardown has nowhere but the
    // registry left to resolve from.
    test('drops transforms and mutex but preserves source maps', () => {
      const {cache} = makeFixture(
        'orig',
        transformResult('transformed', '/maps/a.js.map'),
      );
      cache.transform('/a.js', userOptions);
      cache.setMutex('/key', Promise.resolve());

      cache.clear();
      expect(cache.getCachedSource('/a.js')).toBeUndefined();
      expect(cache.hasMutex('/key')).toBe(false);
      expect(cache.getSourceMaps().get('/a.js')).toBe('/maps/a.js.map');
    });
  });

  test('getEntries returns the live map (read-only consumers see updates)', () => {
    const {cache} = makeFixture('orig', transformResult('transformed'));
    const entries = cache.getEntries();
    expect(entries.size).toBe(0);
    cache.transform('/a.js', userOptions);
    expect(entries.size).toBe(1);
    expect(entries.get('/a.js')?.code).toBe('transformed');
  });
});
