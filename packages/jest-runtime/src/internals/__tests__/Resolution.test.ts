/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {
  hasSyncEsm,
  testWithSyncEsm,
  testWithVmEsm,
  testWithoutSyncEsm,
} from '@jest/test-utils';
import {ModuleMap} from 'jest-haste-map';
import Resolver from 'jest-resolve';
import {Resolution} from '../Resolution';

jest.mock('graceful-fs', () => ({
  ...jest.requireActual<typeof import('graceful-fs')>('graceful-fs'),
  existsSync: jest.fn(() => false),
}));

// `module-sync` is only offered to `require()` when Node can load ESM that way.
const CJS = hasSyncEsm
  ? ['require', 'module-sync', 'node', 'default']
  : ['require', 'node', 'default'];
const CJS_WITHOUT_NODE = CJS.filter(c => c !== 'node');
const ESM = ['import', 'module-sync', 'default'];

function makeResolver(
  overrides: Partial<Resolver> = {},
  {customResolver}: {customResolver?: string} = {},
): Resolver {
  const lookupsOwner = new Resolver(ModuleMap.create('/'), {
    extensions: ['.js'],
    hasCoreModules: true,
    moduleDirectories: ['node_modules'],
    resolver: customResolver,
    rootDir: '/',
  });
  const base = {
    canResolveSync: jest.fn(() => true),
    getGlobalPaths: jest.fn(() => ['/g']),
    getMockModule: jest.fn(() => '/mock'),
    getMockModuleAsync: jest.fn(async () => '/mock-async'),
    getModule: jest.fn(() => '/m'),
    getModuleID: jest.fn(() => 'id'),
    getModuleIDAsync: jest.fn(async () => 'id-async'),
    getModuleLookups: lookupsOwner.getModuleLookups.bind(lookupsOwner),
    getModulePath: jest.fn(() => '/mp'),
    getModulePaths: jest.fn(() => ['/p']),
    isCoreModule: jest.fn(() => false),
    normalizeCoreModuleSpecifier: jest.fn((n: string) => n),
    resolveMockPath: lookupsOwner.resolveMockPath.bind(lookupsOwner),
    resolveModule: jest.fn((_from: string, to: string) => `/resolved/${to}`),
    resolveModuleAsync: jest.fn(
      async (_from: string, to: string) => `/resolved-async/${to}`,
    ),
    resolveModuleFromDirIfExists: jest.fn(() => '/from-dir'),
    resolveStubModuleName: jest.fn(() => '/stub'),
  };
  return {...base, ...overrides} as unknown as Resolver;
}

describe('Resolution', () => {
  describe('isExplicitlyCommonjs', () => {
    const commonjsPackageDir = path.join(
      __dirname,
      '..',
      '..',
      '__tests__',
      'test_esm_interop_root',
      'node_modules',
      'commonjs-marked',
    );

    test('true for a .js file in a "type": "commonjs" package', () => {
      const resolution = new Resolution(makeResolver(), undefined, []);
      expect(
        resolution.isExplicitlyCommonjs(
          path.join(commonjsPackageDir, 'index.js'),
        ),
      ).toBe(true);
    });

    test('true for .cjs and .cts files, whatever the package says', () => {
      const resolution = new Resolution(makeResolver(), [], []);
      expect(resolution.isExplicitlyCommonjs('/project/entry.cjs')).toBe(true);
      expect(resolution.isExplicitlyCommonjs('/project/entry.cts')).toBe(true);
    });

    test('false for files whose extension already decides ESM', () => {
      const resolution = new Resolution(makeResolver(), undefined, ['.mts']);
      expect(
        resolution.isExplicitlyCommonjs(
          path.join(commonjsPackageDir, 'entry.mjs'),
        ),
      ).toBe(false);
      expect(
        resolution.isExplicitlyCommonjs(
          path.join(commonjsPackageDir, 'entry.mts'),
        ),
      ).toBe(false);
    });
  });

  describe('conditions', () => {
    testWithSyncEsm(
      'with an environment that has no `exportConditions`, uses Node defaults including "module-sync"',
      () => {
        const resolver = makeResolver();
        const r = new Resolution(resolver, undefined, []);

        r.resolveCjs('/a', 'foo');
        r.resolveEsm('/a', 'foo');

        expect(resolver.resolveModule).toHaveBeenNthCalledWith(1, '/a', 'foo', {
          conditions: ['require', 'module-sync', 'node', 'default'],
        });
        expect(resolver.resolveModule).toHaveBeenNthCalledWith(2, '/a', 'foo', {
          conditions: ['import', 'module-sync', 'default'],
        });
      },
    );

    testWithoutSyncEsm(
      'omits "module-sync" from the CJS conditions when require(esm) is unavailable',
      () => {
        const resolver = makeResolver();
        const r = new Resolution(resolver, undefined, []);

        r.resolveCjs('/a', 'foo');
        r.resolveEsm('/a', 'foo');

        expect(resolver.resolveModule).toHaveBeenNthCalledWith(1, '/a', 'foo', {
          conditions: ['require', 'node', 'default'],
        });
        expect(resolver.resolveModule).toHaveBeenNthCalledWith(2, '/a', 'foo', {
          conditions: ['import', 'module-sync', 'default'],
        });
      },
    );

    test('does not add "node" when the environment provides its own conditions', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, ['browser'], []);

      r.resolveCjs('/a', 'foo');

      const {conditions} = (resolver.resolveModule as jest.Mock).mock
        .calls[0][2] as {conditions: Array<string>};
      expect(conditions).toContain('browser');
      expect(conditions).not.toContain('node');
    });

    test('does not add "node" when the environment provides no conditions', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, [], []);

      r.resolveCjs('/a', 'foo');

      const {conditions} = (resolver.resolveModule as jest.Mock).mock
        .calls[0][2] as {conditions: Array<string>};
      expect(conditions).not.toContain('node');
    });

    test('appends env-provided conditions and de-dupes', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, ['default', 'browser'], []);

      r.resolveCjs('/a', 'foo');
      r.resolveEsm('/a', 'foo');

      expect(resolver.resolveModule).toHaveBeenNthCalledWith(1, '/a', 'foo', {
        conditions: CJS_WITHOUT_NODE.concat('browser'),
      });
      expect(resolver.resolveModule).toHaveBeenNthCalledWith(2, '/a', 'foo', {
        conditions: [...ESM, 'browser'],
      });
    });
  });

  describe('sync resolve cache', () => {
    test('caches by (from, to) and only calls underlying resolver once', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      expect(r.resolveCjs('/a', 'foo')).toBe('/resolved/foo');
      expect(r.resolveCjs('/a', 'foo')).toBe('/resolved/foo');
      expect(r.resolveCjs('/a', 'bar')).toBe('/resolved/bar');

      expect(resolver.resolveModule).toHaveBeenCalledTimes(2);
      expect(resolver.resolveModule).toHaveBeenNthCalledWith(1, '/a', 'foo', {
        conditions: CJS,
      });
      expect(resolver.resolveModule).toHaveBeenNthCalledWith(2, '/a', 'bar', {
        conditions: CJS,
      });
    });

    test('cjs and esm caches are independent', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      r.resolveCjs('/a', 'foo');
      r.resolveEsm('/a', 'foo');

      expect(resolver.resolveModule).toHaveBeenCalledTimes(2);
      expect(resolver.resolveModule).toHaveBeenNthCalledWith(1, '/a', 'foo', {
        conditions: CJS,
      });
      expect(resolver.resolveModule).toHaveBeenNthCalledWith(2, '/a', 'foo', {
        conditions: ESM,
      });
    });

    test('falsy `to` short-circuits to `from` without consulting the resolver', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      expect(r.resolveCjs('/a', undefined)).toBe('/a');
      expect(r.resolveEsm('/a', undefined)).toBe('/a');
      expect(resolver.resolveModule).not.toHaveBeenCalled();
    });

    test('test files with the same resolver and conditions share results', () => {
      const resolver = makeResolver();
      const first = new Resolution(resolver, ['node'], []);
      const second = new Resolution(resolver, ['node'], []);

      first.resolveCjs('/a', 'foo');
      first.resolveEsm('/a', 'foo');
      first.resolveInternal('/a', 'foo');
      expect(resolver.resolveModule).toHaveBeenCalledTimes(3);

      expect(second.resolveCjs('/a', 'foo')).toBe('/resolved/foo');
      expect(second.resolveEsm('/a', 'foo')).toBe('/resolved/foo');
      expect(second.resolveInternal('/a', 'foo')).toBe('/resolved/foo');
      expect(resolver.resolveModule).toHaveBeenCalledTimes(3);
    });

    test('test files with different environment conditions do not share results', () => {
      const resolver = makeResolver();

      new Resolution(resolver, ['node'], []).resolveCjs('/a', 'foo');
      new Resolution(resolver, ['browser'], []).resolveCjs('/a', 'foo');

      expect(resolver.resolveModule).toHaveBeenCalledTimes(2);
    });

    test('clear() keeps shared results', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, [], []);

      r.resolveCjs('/a', 'foo');
      r.resolveEsm('/a', 'foo');
      r.clear();
      r.resolveCjs('/a', 'foo');
      r.resolveEsm('/a', 'foo');

      expect(resolver.resolveModule).toHaveBeenCalledTimes(2);
    });

    test('a failed resolution is retried', () => {
      const resolver = makeResolver();
      jest.mocked(resolver.resolveModule).mockImplementationOnce(() => {
        throw new Error('Cannot find module');
      });
      const r = new Resolution(resolver, [], []);

      expect(() => r.resolveCjs('/a', 'foo')).toThrow('Cannot find module');
      expect(r.resolveCjs('/a', 'foo')).toBe('/resolved/foo');
    });

    test('with a custom resolver, only internal modules are shared', () => {
      const resolver = makeResolver({}, {customResolver: '/custom.js'});
      const first = new Resolution(resolver, [], []);
      const second = new Resolution(resolver, [], []);

      for (const r of [first, second]) {
        r.resolveCjs('/a', 'foo');
        r.resolveCjs('/a', 'foo');
        r.resolveEsm('/a', 'foo');
        r.resolveInternal('/a', 'foo');
      }

      expect(resolver.resolveModule).toHaveBeenCalledTimes(5);
    });

    test('with a custom resolver, clear() drops both caches', () => {
      const resolver = makeResolver({}, {customResolver: '/custom.js'});
      const r = new Resolution(resolver, [], []);

      r.resolveCjs('/a', 'foo');
      r.resolveEsm('/a', 'foo');
      expect(resolver.resolveModule).toHaveBeenCalledTimes(2);

      r.clear();
      r.resolveCjs('/a', 'foo');
      r.resolveEsm('/a', 'foo');
      expect(resolver.resolveModule).toHaveBeenCalledTimes(4);
    });
  });

  describe('markResolvedForCjs', () => {
    test('uses the path as it is, only for the same importer', () => {
      const resolution = new Resolution(makeResolver(), [], []);

      resolution.markResolvedForCjs('/a', '/b.cjs');

      expect(resolution.resolveCjs('/a', '/b.cjs')).toBe('/b.cjs');
      expect(resolution.resolveCjs('/other', '/b.cjs')).toBe(
        '/resolved//b.cjs',
      );
    });

    test('does not affect another test file with the same resolver', () => {
      const resolver = makeResolver();

      new Resolution(resolver, [], []).markResolvedForCjs('/a', '/b.cjs');

      expect(new Resolution(resolver, [], []).resolveCjs('/a', '/b.cjs')).toBe(
        '/resolved//b.cjs',
      );
    });
  });

  describe('async resolve', () => {
    test('does not cache (each call hits the resolver)', async () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      await r.resolveEsmAsync('/a', 'foo');
      await r.resolveEsmAsync('/a', 'foo');

      expect(resolver.resolveModuleAsync).toHaveBeenCalledTimes(2);
      expect(resolver.resolveModuleAsync).toHaveBeenCalledWith('/a', 'foo', {
        conditions: ESM,
      });
    });

    test('falsy `to` short-circuits to `from`', async () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      await expect(r.resolveEsmAsync('/a', undefined)).resolves.toBe('/a');
      expect(resolver.resolveModuleAsync).not.toHaveBeenCalled();
    });
  });

  describe('moduleID lookups pass the right conditions', () => {
    const virtualMocks = new Map<string, boolean>();

    test('getCjsModuleId uses cjs conditions', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      r.getCjsModuleId(virtualMocks, '/a', 'foo');
      expect(resolver.getModuleID).toHaveBeenCalledWith(
        virtualMocks,
        '/a',
        'foo',
        {conditions: CJS},
      );
    });

    test('getEsmModuleId uses esm conditions', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      r.getEsmModuleId(virtualMocks, '/a', 'foo');
      expect(resolver.getModuleID).toHaveBeenCalledWith(
        virtualMocks,
        '/a',
        'foo',
        {conditions: ESM},
      );
    });

    test('getEsmModuleIdAsync uses esm conditions', async () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      await r.getEsmModuleIdAsync(virtualMocks, '/a', 'foo');
      expect(resolver.getModuleIDAsync).toHaveBeenCalledWith(
        virtualMocks,
        '/a',
        'foo',
        {conditions: ESM},
      );
    });

    test('passes one long-lived options object across calls', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      r.getCjsModuleId(virtualMocks, '/a', 'foo');
      r.getCjsModuleId(virtualMocks, '/b', 'bar');

      const getModuleID = jest.mocked(resolver.getModuleID);
      expect(getModuleID.mock.calls[0][3]).toBe(getModuleID.mock.calls[1][3]);
    });
  });

  describe('mock module lookups', () => {
    test('getCjsMockModule uses cjs conditions', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      expect(r.getCjsMockModule('/a', 'foo')).toBe('/mock');
      expect(resolver.getMockModule).toHaveBeenCalledWith('/a', 'foo', {
        conditions: CJS,
      });
    });

    test('getEsmMockModule uses esm conditions', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      expect(r.getEsmMockModule('/a', 'foo')).toBe('/mock');
      expect(resolver.getMockModule).toHaveBeenCalledWith('/a', 'foo', {
        conditions: ESM,
      });
    });

    test('asks the resolver once for each importer and name', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, [], []);

      r.getCjsMockModule('/a', 'foo');
      r.getCjsMockModule('/a', 'foo');
      expect(resolver.getMockModule).toHaveBeenCalledTimes(1);

      r.getCjsMockModule('/b', 'foo');
      r.getCjsMockModule('/a', 'bar');
      expect(resolver.getMockModule).toHaveBeenCalledTimes(3);
    });

    test('remembers that a name has no mock module', () => {
      const resolver = makeResolver();
      jest.mocked(resolver.getMockModule).mockReturnValue(null);
      const r = new Resolution(resolver, [], []);

      expect(r.getCjsMockModule('/a', 'foo')).toBeNull();
      expect(r.getCjsMockModule('/a', 'foo')).toBeNull();
      expect(resolver.getMockModule).toHaveBeenCalledTimes(1);
    });

    test('keeps the cjs and esm answers apart', () => {
      const resolver = makeResolver();
      jest
        .mocked(resolver.getMockModule)
        .mockImplementation((_from, _name, options) =>
          options?.conditions === undefined ||
          options.conditions.includes('require')
            ? '/cjs-mock'
            : '/esm-mock',
        );
      const r = new Resolution(resolver, [], []);

      expect(r.getCjsMockModule('/a', 'foo')).toBe('/cjs-mock');
      expect(r.getEsmMockModule('/a', 'foo')).toBe('/esm-mock');
    });

    test('test files share the answers, including that there is no mock', () => {
      const resolver = makeResolver();
      jest.mocked(resolver.getMockModule).mockReturnValue(null);

      new Resolution(resolver, [], []).getCjsMockModule('/a', 'foo');
      const second = new Resolution(resolver, [], []);

      expect(second.getCjsMockModule('/a', 'foo')).toBeNull();
      expect(resolver.getMockModule).toHaveBeenCalledTimes(1);
    });

    test('with a custom resolver, clear() makes the next lookup ask it again', () => {
      const resolver = makeResolver({}, {customResolver: '/custom.js'});
      const r = new Resolution(resolver, [], []);

      r.getCjsMockModule('/a', 'foo');
      r.clear();
      r.getCjsMockModule('/a', 'foo');

      expect(resolver.getMockModule).toHaveBeenCalledTimes(2);
    });

    test('getEsmMockModuleAsync uses esm conditions', async () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      await expect(r.getEsmMockModuleAsync('/a', 'foo')).resolves.toBe(
        '/mock-async',
      );
      expect(resolver.getMockModuleAsync).toHaveBeenCalledWith('/a', 'foo', {
        conditions: ESM,
      });
    });

    test('resolveCjsStub uses cjs conditions', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      expect(r.resolveCjsStub('/a', 'foo')).toBe('/stub');
      expect(resolver.resolveStubModuleName).toHaveBeenCalledWith('/a', 'foo', {
        conditions: CJS,
      });
    });

    test('resolveCjsFromDirIfExists forwards conditions and paths', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      r.resolveCjsFromDirIfExists('/dir', 'foo', ['/p1']);
      expect(resolver.resolveModuleFromDirIfExists).toHaveBeenCalledWith(
        '/dir',
        'foo',
        {conditions: CJS, paths: ['/p1']},
      );

      r.resolveCjsFromDirIfExists('/dir', 'foo');
      expect(resolver.resolveModuleFromDirIfExists).toHaveBeenLastCalledWith(
        '/dir',
        'foo',
        {conditions: CJS, paths: undefined},
      );
    });
  });

  describe('findManualMock', () => {
    const existsSync = fs.existsSync as jest.MockedFunction<
      typeof fs.existsSync
    >;

    beforeEach(() => {
      existsSync.mockReset();
      existsSync.mockReturnValue(false);
    });

    test('returns the root manual mock for a non-core specifier', () => {
      const resolver = makeResolver({
        getMockModule: jest.fn(() => '/root-mock.js'),
      });
      const r = new Resolution(resolver, undefined, []);
      expect(r.findManualMock('/from.js', 'lib')).toBe('/root-mock.js');
    });

    test('uses normalized core module specifier when isCoreModule is true', () => {
      const resolver = makeResolver({
        getMockModule: jest.fn(() => '/core-mock.js'),
        isCoreModule: jest.fn(() => true),
        normalizeCoreModuleSpecifier: jest.fn(() => 'fs'),
      });
      const r = new Resolution(resolver, undefined, []);
      expect(r.findManualMock('/from.js', 'node:fs')).toBe('/core-mock.js');
      expect(resolver.normalizeCoreModuleSpecifier).toHaveBeenCalledWith(
        'node:fs',
      );
      expect(resolver.getMockModule).toHaveBeenCalledWith('/from.js', 'fs', {
        conditions: CJS,
      });
    });

    test('falls back to sibling __mocks__ entry when fs.existsSync agrees', () => {
      const resolver = makeResolver({
        getMockModule: jest.fn(() => null),
        resolveModule: jest.fn(() => '/path/to/lib.js'),
      });
      existsSync.mockReturnValue(true);
      const r = new Resolution(resolver, undefined, []);
      const expected = path.join('/path/to', '__mocks__', 'lib.js');
      expect(r.findManualMock('/from.js', 'lib')).toBe(expected);
      expect(existsSync).toHaveBeenCalledWith(expected);
    });

    test('returns null when neither root nor sibling mock exists', () => {
      const resolver = makeResolver({
        getMockModule: jest.fn(() => null),
        resolveModule: jest.fn(() => '/path/to/lib.js'),
      });
      const r = new Resolution(resolver, undefined, []);
      expect(r.findManualMock('/from.js', 'lib')).toBeNull();
    });

    test('caches the result so repeated calls do not re-stat', () => {
      const resolver = makeResolver({
        getMockModule: jest.fn(() => null),
        resolveModule: jest.fn(() => '/path/to/lib.js'),
      });
      const r = new Resolution(resolver, undefined, []);
      r.findManualMock('/from.js', 'lib');
      r.findManualMock('/from.js', 'lib');
      r.findManualMock('/from.js', 'lib');
      expect(existsSync).toHaveBeenCalledTimes(1);
      expect(resolver.getMockModule).toHaveBeenCalledTimes(1);
    });

    test('caches negative results (null) too', () => {
      const resolver = makeResolver({
        getMockModule: jest.fn(() => null),
        resolveModule: jest.fn(() => '/path/to/lib.js'),
      });
      const r = new Resolution(resolver, undefined, []);
      expect(r.findManualMock('/from.js', 'lib')).toBeNull();
      expect(r.findManualMock('/from.js', 'lib')).toBeNull();
      expect(existsSync).toHaveBeenCalledTimes(1);
    });

    test('shares cache between core specifier and its `node:`-prefixed form', () => {
      const resolver = makeResolver({
        getMockModule: jest.fn(() => '/core-mock.js'),
        isCoreModule: jest.fn(() => true),
        normalizeCoreModuleSpecifier: jest.fn((name: string) =>
          name.replace(/^node:/, ''),
        ),
      });
      const r = new Resolution(resolver, undefined, []);
      r.findManualMock('/from.js', 'fs');
      r.findManualMock('/from.js', 'node:fs');
      // Both call sites should hit the same cache entry - only one underlying
      // `getMockModule` lookup, not two.
      expect(resolver.getMockModule).toHaveBeenCalledTimes(1);
    });

    test('clear() drops the manual-mock cache', () => {
      const resolver = makeResolver({
        getMockModule: jest.fn(() => null),
        resolveModule: jest.fn(() => '/path/to/lib.js'),
      });
      const r = new Resolution(resolver, undefined, []);
      r.findManualMock('/from.js', 'lib');
      r.clear();
      r.findManualMock('/from.js', 'lib');
      expect(existsSync).toHaveBeenCalledTimes(2);
    });
  });

  describe('pure pass-throughs', () => {
    test('forwards calls without options', () => {
      const resolver = makeResolver();
      const r = new Resolution(resolver, undefined, []);

      expect(r.isCoreModule('fs')).toBe(false);
      expect(resolver.isCoreModule).toHaveBeenCalledWith('fs');

      expect(r.normalizeCoreModuleSpecifier('node:fs')).toBe('node:fs');
      expect(resolver.normalizeCoreModuleSpecifier).toHaveBeenCalledWith(
        'node:fs',
      );

      expect(r.getModule('foo')).toBe('/m');
      expect(r.getModulePath('/a', 'foo')).toBe('/mp');
      expect(r.getModulePaths('/a')).toEqual(['/p']);
      expect(r.getGlobalPaths('foo')).toEqual(['/g']);
      expect(r.canResolveSync()).toBe(true);
    });
  });

  describe('shouldLoadAsEsm', () => {
    test('returns true for .wasm regardless of config', () => {
      const r = new Resolution(makeResolver(), [], []);
      expect(r.shouldLoadAsEsm('/a/b.wasm')).toBe(true);
    });

    testWithVmEsm('returns true for .mjs', () => {
      const r = new Resolution(makeResolver(), [], []);
      expect(r.shouldLoadAsEsm('/a/b.mjs')).toBe(true);
    });

    testWithVmEsm(
      'returns false for .js without an ESM-marker package.json',
      () => {
        const r = new Resolution(makeResolver(), [], []);
        expect(r.shouldLoadAsEsm('/a/b.js')).toBe(false);
      },
    );

    testWithVmEsm('honors extensionsToTreatAsEsm', () => {
      const r = new Resolution(makeResolver(), [], ['.ts']);
      expect(r.shouldLoadAsEsm('/a/b.ts')).toBe(true);
    });
  });
});
