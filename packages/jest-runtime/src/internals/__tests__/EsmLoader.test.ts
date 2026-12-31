/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {pathToFileURL} from 'node:url';
import {SourceTextModule, SyntheticModule, createContext} from 'node:vm';
import {testWithSyncEsm, testWithVmEsm} from '@jest/test-utils';
import type {JestEnvironment} from '@jest/environment';
import {invariant} from 'jest-util';
import type {CjsExportsCache} from '../CjsExportsCache';
import {EsmLoader, LOAD_ASYNC} from '../EsmLoader';
import {CjsParseError} from '../ModuleExecutor';
import type {FileCache} from '../FileCache';
import type {JestGlobals} from '../JestGlobals';
import type {MockState} from '../MockState';
import {ModuleRegistries} from '../ModuleRegistries';
import type {Resolution} from '../Resolution';
import {TestState} from '../TestState';
import type {TransformCache} from '../TransformCache';
import type {CoreModuleProvider} from '../cjsRequire';

const M_KEY = pathToFileURL('/m.mjs').href;
const DEP_CJS_KEY = pathToFileURL('/dep.cjs').href;

type Stubs = {
  resolution: jest.Mocked<Resolution>;
  fileCache: jest.Mocked<FileCache>;
  transformCache: jest.Mocked<TransformCache>;
  registries: jest.Mocked<ModuleRegistries>;
  mockState: jest.Mocked<MockState>;
  environment: JestEnvironment;
  cjsExportsCache: jest.Mocked<CjsExportsCache>;
  coreModule: jest.Mocked<CoreModuleProvider>;
  jestGlobals: jest.Mocked<JestGlobals>;
  shouldLoadAsEsm: jest.MockedFunction<(modulePath: string) => boolean>;
  containsModuleSyntax: jest.MockedFunction<
    (source: string, filename: string) => boolean
  >;
  requireModule: jest.MockedFunction<
    (from: string, moduleName: string) => unknown
  >;
  requireModuleOrMock: jest.MockedFunction<
    (from: string, moduleName: string) => unknown
  >;
  testState: TestState;
  logFormattedReferenceError: jest.MockedFunction<(msg: string) => void>;
};

function makeLoader(overrides: Partial<Stubs> = {}) {
  const context = createContext({});
  const esmRegistry = new Map<string, unknown>();
  const logFormattedReferenceError = jest.fn();
  const stubs: Stubs = {
    cjsExportsCache: {
      getExportsOf: jest.fn(() => []),
    } as unknown as jest.Mocked<CjsExportsCache>,
    containsModuleSyntax: jest.fn(() => false),
    coreModule: {
      require: jest.fn(),
    } as unknown as jest.Mocked<CoreModuleProvider>,
    environment: {
      getVmContext: () => context,
    } as unknown as JestEnvironment,
    fileCache: {
      readFileBuffer: jest.fn(),
    } as unknown as jest.Mocked<FileCache>,
    jestGlobals: {
      esmGlobalsModule: jest.fn(),
      jestObjectFor: jest.fn(),
    } as unknown as jest.Mocked<JestGlobals>,
    logFormattedReferenceError,
    mockState: {
      getEsmFactory: jest.fn(() => undefined),
      getEsmModuleId: jest.fn((from, name) => `${from}\0${name}`),
      hasRequestedPathEsmMock: jest.fn(() => false),
      shouldMockEsmSync: jest.fn((_from, name) => ({
        moduleID: name,
        shouldMock: false,
      })),
    } as unknown as jest.Mocked<MockState>,
    registries: {
      getActiveEsmRegistry: jest.fn(() => esmRegistry),
      getActiveModuleMockRegistry: jest.fn(() => new Map()),
      getModuleMock: jest.fn(),
      setModuleMock: jest.fn(),
    } as unknown as jest.Mocked<ModuleRegistries>,
    requireModule: jest.fn<(from: string, moduleName: string) => unknown>(),
    requireModuleOrMock:
      jest.fn<(from: string, moduleName: string) => unknown>(),
    resolution: {
      canResolveSync: jest.fn(() => true),
      isCoreModule: jest.fn(() => false),
      isExplicitlyCommonjs: jest.fn(() => false),
      markResolvedForCjs: jest.fn(),
      resolveEsm: jest.fn((_from, name) => name),
    } as unknown as jest.Mocked<Resolution>,
    shouldLoadAsEsm: jest.fn(() => true),
    testState: new TestState(logFormattedReferenceError),
    transformCache: {
      canTransformSync: jest.fn(() => true),
      hasMutex: jest.fn(() => false),
      transform: jest.fn(),
    } as unknown as jest.Mocked<TransformCache>,
    ...overrides,
  };
  const loader = new EsmLoader({
    cjsExportsCache: stubs.cjsExportsCache,
    containsModuleSyntax: stubs.containsModuleSyntax,
    coreModule: stubs.coreModule,
    environment: stubs.environment,
    fileCache: stubs.fileCache,
    jestGlobals: stubs.jestGlobals,
    mockState: stubs.mockState,
    registries: stubs.registries,
    requireModule: stubs.requireModule,
    requireModuleOrMock: stubs.requireModuleOrMock,
    resolution: stubs.resolution,
    shouldLoadAsEsm: stubs.shouldLoadAsEsm,
    testPath: '/test.js',
    testState: stubs.testState,
    transformCache: stubs.transformCache,
  });
  return {context, esmRegistry, loader, stubs};
}

describe('EsmLoader.tryLoadGraphSync', () => {
  test('throws ERR_UNKNOWN_BUILTIN_MODULE for a core root with a suffix', () => {
    const {loader} = makeLoader({
      resolution: {
        isCoreModule: jest.fn((name: string) => name === 'fs'),
      } as unknown as jest.Mocked<Resolution>,
    });
    expect(() => loader.tryLoadGraphSync('fs', '?q', 'sync-preferred')).toThrow(
      expect.objectContaining({
        code: 'ERR_UNKNOWN_BUILTIN_MODULE',
        message: 'No such built-in module: node:fs?q',
      }),
    );
  });

  test('throws when testState reports torn down', () => {
    const {loader, stubs} = makeLoader();
    stubs.testState.teardown();
    expect(() =>
      loader.tryLoadGraphSync('/m.mjs', '', 'sync-preferred'),
    ).toThrow('torn down');
    expect(stubs.logFormattedReferenceError).toHaveBeenCalledWith(
      expect.stringContaining('torn down'),
    );
  });

  testWithVmEsm(
    'returns cached fully-evaluated entry from registry',
    async () => {
      const {context, esmRegistry, loader} = makeLoader();
      const cached = new SyntheticModule(['x'], () => {}, {
        context,
        identifier: '/m.mjs',
      });
      // Settle to `'evaluated'` - that's the contract for cache reuse.
      await cached.link(() => {
        throw new Error('no deps');
      });
      await cached.evaluate();
      esmRegistry.set(M_KEY, cached);
      const result = loader.tryLoadGraphSync('/m.mjs', '', 'sync-preferred');
      expect(result).toBe(cached);
    },
  );

  testWithVmEsm(
    'bails when registry holds an unlinked module (legacy mid-flight stash)',
    () => {
      // Regression: `loadEsmModule`'s source-text branch does `registry.set`
      // before `link()` runs, leaving an `'unlinked'` SourceTextModule in the
      // registry. The sync graph used to treat any non-Promise registry entry
      // as a cache hit, then crash on `.namespace` access in
      // `requireEsmModule`. The fix is to gate cache reuse on settled status.
      const {context, esmRegistry, loader} = makeLoader();
      const stashed = new SourceTextModule('export const x = 1;', {
        context,
        identifier: '/m.mjs',
      });
      expect(stashed.status).toBe('unlinked');
      esmRegistry.set(M_KEY, stashed);
      const result = loader.tryLoadGraphSync('/m.mjs', '', 'sync-preferred');
      expect(result).toBe(LOAD_ASYNC);
    },
  );

  testWithVmEsm(
    'rethrows the cached error when registry holds an errored module',
    async () => {
      const {context, esmRegistry, loader} = makeLoader();
      const errored = new SyntheticModule(
        ['x'],
        () => {
          throw new Error('boom from module body');
        },
        {context, identifier: '/m.mjs'},
      );
      await errored.link(() => {
        throw new Error('no deps');
      });
      // Drive to `'errored'` by forcing evaluate to fail.
      await errored.evaluate().catch(() => {});
      expect(errored.status).toBe('errored');
      esmRegistry.set(M_KEY, errored);
      expect(() =>
        loader.tryLoadGraphSync('/m.mjs', '', 'sync-preferred'),
      ).toThrow('boom from module body');
    },
  );

  testWithVmEsm(
    'rethrows when tryCommitSynthetic finds an errored entry (CJS-as-ESM)',
    async () => {
      // `resolveSpecifierForSyncGraph`'s CJS-as-ESM branch goes through
      // `tryCommitSynthetic`. If the registry holds a previously-errored
      // synthetic at that key, we should rethrow the original error rather
      // than bail with a misleading "concurrent import" ERR_REQUIRE_ESM.
      const {context, esmRegistry, loader, stubs} = makeLoader({
        shouldLoadAsEsm: jest.fn(() => false),
      });
      // Pre-stash an errored synth at the cjs-as-esm cache key.
      const errored = new SyntheticModule(
        ['x'],
        () => {
          throw new Error('cached cjs-as-esm error');
        },
        {context, identifier: '/dep.cjs'},
      );
      await errored.link(() => {
        throw new Error('no deps');
      });
      await errored.evaluate().catch(() => {});
      expect(errored.status).toBe('errored');
      esmRegistry.set(DEP_CJS_KEY, errored);

      stubs.transformCache.transform.mockReturnValue(
        "import {x} from './dep.cjs'; globalThis.__x = x;",
      );
      stubs.resolution.resolveEsm.mockReturnValue('/dep.cjs');

      expect(() =>
        loader.tryLoadGraphSync('/entry.mjs', '', 'sync-required'),
      ).toThrow('cached cjs-as-esm error');
    },
  );

  testWithSyncEsm(
    'falls through to native ESM when a CJS dep throws CjsParseError',
    () => {
      // When a .cjs file has ESM syntax, `buildCjsAsEsmSyntheticModule` throws
      // `CjsParseError`. `resolveSpecifierForSyncGraph` catches it and falls
      // through to the native ESM enqueue path rather than crashing the graph.
      const {loader, stubs} = makeLoader({
        shouldLoadAsEsm: jest.fn(p => !p.endsWith('.cjs')),
      });
      stubs.requireModuleOrMock.mockImplementation(() => {
        throw new CjsParseError(
          new SyntaxError('export is not defined'),
          '/dep.cjs',
        );
      });
      // TLA in the dep triggers hasAsyncGraph → LOAD_ASYNC, proving the dep
      // was enqueued as native ESM rather than crashing on CjsParseError.
      stubs.transformCache.transform.mockImplementation((modulePath: string) =>
        modulePath === '/dep.cjs'
          ? 'export const x = await Promise.resolve(1);'
          : "import {x} from './dep.cjs'; globalThis.__x = x;",
      );
      stubs.resolution.resolveEsm.mockReturnValue('/dep.cjs');

      const result = loader.tryLoadGraphSync(
        '/entry.mjs',
        '',
        'sync-preferred',
      );
      expect(result).toBe(LOAD_ASYNC);
    },
  );

  testWithVmEsm(
    'rethrows when an existing module mock is errored (importMockSync)',
    async () => {
      const {context, esmRegistry, loader, stubs} = makeLoader({
        mockState: {
          getEsmFactory: jest.fn(() => undefined),
          getEsmModuleId: jest.fn(() => '/dep.mjs'),
          shouldMockEsmSync: jest.fn((_from, name) => ({
            moduleID: name,
            shouldMock: true,
          })),
        } as unknown as jest.Mocked<MockState>,
      });
      const erroredMock = new SyntheticModule(
        ['x'],
        () => {
          throw new Error('mock evaluation failed');
        },
        {context, identifier: '/dep.mjs'},
      );
      await erroredMock.link(() => {
        throw new Error('no deps');
      });
      await erroredMock.evaluate().catch(() => {});
      expect(erroredMock.status).toBe('errored');
      // module-mock store, not the active registry
      stubs.registries.getModuleMock.mockReturnValue(erroredMock);
      stubs.transformCache.transform.mockReturnValue(
        "import './dep.mjs'; globalThis.__x = 1;",
      );
      // unused but keep the registry intentionally empty for clarity
      void esmRegistry;

      expect(() =>
        loader.tryLoadGraphSync('/entry.mjs', '', 'sync-required'),
      ).toThrow('mock evaluation failed');
    },
  );

  test("returns 'load-async' when registry has a mid-flight Promise (legacy async load)", () => {
    const {esmRegistry, loader} = makeLoader();
    esmRegistry.set(M_KEY, Promise.resolve());
    const result = loader.tryLoadGraphSync('/m.mjs', '', 'sync-preferred');
    expect(result).toBe(LOAD_ASYNC);
  });

  test("returns 'load-async' when transformCache holds a mutex on the root", () => {
    const {loader, stubs} = makeLoader({
      transformCache: {
        canTransformSync: jest.fn(() => true),
        hasMutex: jest.fn(() => true),
        transform: jest.fn(),
      } as unknown as jest.Mocked<TransformCache>,
    });
    const result = loader.tryLoadGraphSync('/m.mjs', '', 'sync-preferred');
    expect(result).toBe(LOAD_ASYNC);
    expect(stubs.transformCache.hasMutex).toHaveBeenCalledWith(M_KEY);
  });

  testWithVmEsm(
    'routes core-module specifiers through coreModule.require',
    () => {
      const {loader, stubs} = makeLoader({
        resolution: {
          isCoreModule: jest.fn(() => true),
          resolveEsm: jest.fn(),
        } as unknown as jest.Mocked<Resolution>,
      });
      stubs.coreModule.require.mockReturnValue({foo: 'bar'});
      const result = loader.tryLoadGraphSync('fs', '', 'sync-preferred');
      expect(stubs.coreModule.require).toHaveBeenCalledWith('node:fs');
      expect(result).not.toBe(LOAD_ASYNC);
      invariant(result !== LOAD_ASYNC, 'Asserted above by the expect');
      expect(result.namespace).toMatchObject({
        default: {foo: 'bar'},
        foo: 'bar',
      });
    },
  );

  testWithVmEsm('gives `fs` and `node:fs` the same namespace object', () => {
    const {esmRegistry, loader, stubs} = makeLoader({
      resolution: {
        isCoreModule: jest.fn(
          (name: string) => name === 'fs' || name === 'node:fs',
        ),
        resolveEsm: jest.fn(),
      } as unknown as jest.Mocked<Resolution>,
    });
    stubs.coreModule.require.mockReturnValue({readFileSync: () => 'x'});
    stubs.transformCache.transform.mockReturnValue(
      [
        "import * as bare from 'fs';",
        "import * as prefixed from 'node:fs';",
        'export const same = bare === prefixed;',
      ].join('\n'),
    );

    const result = loader.tryLoadGraphSync('/entry.mjs', '', 'sync-preferred');

    expect(result).not.toBe(LOAD_ASYNC);
    invariant(result !== LOAD_ASYNC, 'Asserted above by the expect');
    expect((result.namespace as {same: boolean}).same).toBe(true);
    expect(stubs.coreModule.require).toHaveBeenCalledTimes(1);
    expect(esmRegistry.keys().toArray()).toContain('node:fs');
    expect(esmRegistry.keys().toArray()).not.toContain('fs');
  });

  testWithVmEsm(
    'keeps the prefix for builtins that only exist as `node:`',
    () => {
      // `node:sqlite` has no bare counterpart, so stripping the prefix would
      // send the loader looking for a `sqlite` file on disk.
      const {esmRegistry, loader, stubs} = makeLoader({
        resolution: {
          isCoreModule: jest.fn((name: string) => name === 'node:sqlite'),
          resolveEsm: jest.fn(),
        } as unknown as jest.Mocked<Resolution>,
      });
      stubs.coreModule.require.mockReturnValue({DatabaseSync: () => {}});
      stubs.transformCache.transform.mockReturnValue(
        "import * as sqlite from 'node:sqlite';\nexport const loaded = typeof sqlite.DatabaseSync;",
      );

      const result = loader.tryLoadGraphSync(
        '/entry.mjs',
        '',
        'sync-preferred',
      );

      expect(result).not.toBe(LOAD_ASYNC);
      invariant(result !== LOAD_ASYNC, 'Asserted above by the expect');
      expect((result.namespace as {loaded: string}).loaded).toBe('function');
      expect(stubs.coreModule.require).toHaveBeenCalledWith('node:sqlite');
      expect(esmRegistry.keys().toArray()).toContain('node:sqlite');
    },
  );

  testWithVmEsm(
    'import.meta.resolve answers with `node:` for a specifier that maps to a builtin',
    () => {
      // Pins the order: the builtin check has to run on the *resolved* name.
      // `my-dns` is not itself a core module, so checking the incoming
      // specifier would fall through and hand back a bogus `file://` URL.
      const {loader, stubs} = makeLoader({
        resolution: {
          isCoreModule: jest.fn((name: string) => name === 'dns'),
          resolveEsm: jest.fn((_from: string, name: string) =>
            name === 'my-dns' ? 'dns' : name,
          ),
        } as unknown as jest.Mocked<Resolution>,
      });
      stubs.transformCache.transform.mockReturnValue(
        "export const mapped = import.meta.resolve('my-dns');",
      );

      const result = loader.tryLoadGraphSync(
        '/entry.mjs',
        '',
        'sync-preferred',
      );

      expect(result).not.toBe(LOAD_ASYNC);
      invariant(result !== LOAD_ASYNC, 'Asserted above by the expect');
      expect((result.namespace as {mapped: string}).mapped).toBe('node:dns');
    },
  );

  test('sync-required mode rejects async transformers with ERR_REQUIRE_ASYNC_MODULE', () => {
    const {loader} = makeLoader({
      transformCache: {
        canTransformSync: jest.fn(() => false),
        hasMutex: jest.fn(() => false),
        transform: jest.fn(),
      } as unknown as jest.Mocked<TransformCache>,
    });
    expect(() =>
      loader.tryLoadGraphSync('/m.mjs', '', 'sync-required'),
    ).toThrow(
      expect.objectContaining({
        code: 'ERR_REQUIRE_ASYNC_MODULE',
        message: expect.stringContaining('async-only'),
      }),
    );
  });

  test("sync-preferred mode bails ('load-async') on async-only transformer", () => {
    const {loader} = makeLoader({
      transformCache: {
        canTransformSync: jest.fn(() => false),
        hasMutex: jest.fn(() => false),
        transform: jest.fn(),
      } as unknown as jest.Mocked<TransformCache>,
    });
    const result = loader.tryLoadGraphSync('/m.mjs', '', 'sync-preferred');
    expect(result).toBe(LOAD_ASYNC);
  });
});

describe('EsmLoader bridges', () => {
  testWithSyncEsm(
    'routes a CJS dep through requireModuleOrMock (extension-point bridge)',
    () => {
      // A CJS file imported from ESM: `shouldLoadAsEsm` returns false, so the
      // resolver delegates to `buildCjsAsEsmSyntheticModule` which calls back
      // through `requireModuleOrMock` (the override seam).
      const {context, loader, stubs} = makeLoader({
        shouldLoadAsEsm: jest.fn(() => false),
      });
      stubs.requireModuleOrMock.mockReturnValue({fromCjs: 'yes'});
      stubs.cjsExportsCache.getExportsOf.mockReturnValue(new Set(['fromCjs']));
      // The unmarked-ESM probe transforms the dep too - answer per file.
      stubs.transformCache.transform.mockImplementation(filename =>
        filename === '/dep.cjs'
          ? 'module.exports = {fromCjs: undefined};'
          : "import {fromCjs} from './dep.cjs'; globalThis.__cjsBridgeOk = fromCjs;",
      );
      stubs.resolution.resolveEsm.mockReturnValue('/dep.cjs');

      const result = loader.tryLoadGraphSync(
        '/entry.mjs',
        '',
        'sync-preferred',
      );
      expect(result).not.toBe(LOAD_ASYNC);
      expect(stubs.requireModuleOrMock).toHaveBeenCalledWith(
        '/entry.mjs',
        '/dep.cjs',
      );
      expect((context as any).__cjsBridgeOk).toBe('yes');
    },
  );

  testWithSyncEsm(
    'transforms a CJS dep once however many modules import it',
    () => {
      const {loader, stubs} = makeLoader({
        shouldLoadAsEsm: jest.fn(modulePath => modulePath.endsWith('.mjs')),
      });
      const sources: Record<string, string> = {
        '/a.mjs': "import '/shared.js';",
        '/b.mjs': "import '/shared.js';",
        '/entry.mjs': "import '/a.mjs'; import '/b.mjs'; import '/shared.js';",
        '/shared.js': 'module.exports = {};',
      };
      stubs.transformCache.transform.mockImplementation(
        filename => sources[filename],
      );

      loader.tryLoadGraphSync('/entry.mjs', '', 'sync-preferred');

      const transformed = stubs.transformCache.transform.mock.calls.map(
        ([filename]) => filename,
      );
      expect(transformed.filter(name => name === '/shared.js')).toHaveLength(1);
      expect(stubs.requireModuleOrMock).toHaveBeenCalledTimes(1);
    },
  );

  testWithSyncEsm(
    'routes `@jest/globals` through jestGlobals.esmGlobalsModule',
    () => {
      const {context, loader, stubs} = makeLoader();
      stubs.jestGlobals.esmGlobalsModule.mockImplementation(
        (_from, ctx) =>
          new SyntheticModule(
            ['jest'],
            function () {
              this.setExport('jest', {kind: 'jest-stub'});
            },
            {context: ctx, identifier: '@jest/globals'},
          ),
      );
      stubs.transformCache.transform.mockReturnValue(
        "import {jest} from '@jest/globals'; globalThis.__jest = jest;",
      );

      loader.tryLoadGraphSync('/entry.mjs', '', 'sync-preferred');
      expect(stubs.jestGlobals.esmGlobalsModule).toHaveBeenCalledWith(
        '/entry.mjs',
        context,
      );
      expect((context as any).__jest).toEqual({kind: 'jest-stub'});
    },
  );
});

describe('EsmLoader mock dispatch', () => {
  testWithVmEsm(
    'sync-required mode rejects async mock factory with ERR_REQUIRE_ASYNC_MODULE',
    () => {
      const {loader, stubs} = makeLoader({
        mockState: {
          getEsmFactory: jest.fn(() => () => Promise.resolve({})),
          getEsmModuleId: jest.fn(() => 'mid'),
          shouldMockEsmSync: jest.fn((_from, name) => ({
            moduleID: name,
            shouldMock: true,
          })),
        } as unknown as jest.Mocked<MockState>,
      });
      stubs.transformCache.transform.mockReturnValue(
        "import './dep.mjs'; globalThis.__loaded = true;",
      );

      expect(() =>
        loader.tryLoadGraphSync('/entry.mjs', '', 'sync-required'),
      ).toThrow(expect.objectContaining({code: 'ERR_REQUIRE_ASYNC_MODULE'}));
    },
  );

  testWithVmEsm(
    "sync-preferred mode bails on async mock factory ('load-async')",
    () => {
      const {loader, stubs} = makeLoader({
        mockState: {
          getEsmFactory: jest.fn(() => () => Promise.resolve({})),
          getEsmModuleId: jest.fn(() => 'mid'),
          shouldMockEsmSync: jest.fn((_from, name) => ({
            moduleID: name,
            shouldMock: true,
          })),
        } as unknown as jest.Mocked<MockState>,
      });
      stubs.transformCache.transform.mockReturnValue(
        "import './dep.mjs'; globalThis.__loaded = true;",
      );

      const result = loader.tryLoadGraphSync(
        '/entry.mjs',
        '',
        'sync-preferred',
      );
      expect(result).toBe(LOAD_ASYNC);
    },
  );

  testWithSyncEsm(
    'sync mock factory short-circuits the dep with the factory result',
    () => {
      const factory = jest.fn(() => ({mocked: 'value'}));
      const {context, loader, stubs} = makeLoader({
        mockState: {
          getEsmFactory: jest.fn(() => factory),
          getEsmModuleId: jest.fn(() => 'mid'),
          shouldMockEsmSync: jest.fn((_from, name) => ({
            moduleID: name,
            shouldMock: true,
          })),
        } as unknown as jest.Mocked<MockState>,
      });
      stubs.transformCache.transform.mockReturnValue(
        "import {mocked} from './dep.mjs'; globalThis.__mocked = mocked;",
      );

      const result = loader.tryLoadGraphSync(
        '/entry.mjs',
        '',
        'sync-preferred',
      );
      expect(result).not.toBe(LOAD_ASYNC);
      expect(factory).toHaveBeenCalled();
      expect((context as any).__mocked).toBe('value');
    },
  );
});

describe('EsmLoader.requireEsmModule', () => {
  testWithVmEsm(
    'returns the module namespace on a successful sync load',
    async () => {
      const {context, esmRegistry, loader} = makeLoader();
      const synth = new SyntheticModule(
        ['answer'],
        function () {
          this.setExport('answer', 42);
        },
        {context, identifier: '/m.mjs'},
      );
      // Drive the synthetic to `'evaluated'` so its namespace is observable;
      // pre-evaluated registry entries are the contract for cached lookups.
      await synth.link(() => {
        throw new Error('no deps');
      });
      await synth.evaluate();
      esmRegistry.set(M_KEY, synth);
      const ns = loader.requireEsmModule<{answer: number}>('/m.mjs');
      expect(ns.answer).toBe(42);
    },
  );

  test('throws ERR_REQUIRE_ASYNC_MODULE when the resolver is async-only', () => {
    const {loader, stubs} = makeLoader();
    stubs.resolution.canResolveSync.mockReturnValue(false);
    expect(() => loader.requireEsmModule('/m.mjs')).toThrow(
      expect.objectContaining({
        code: 'ERR_REQUIRE_ASYNC_MODULE',
        message: expect.stringContaining('resolver is async-only'),
      }),
    );
  });

  test('throws ERR_REQUIRE_ESM when the registry has a mid-flight Promise', () => {
    const {esmRegistry, loader} = makeLoader();
    esmRegistry.set(M_KEY, Promise.resolve());
    expect(() => loader.requireEsmModule('/m.mjs')).toThrow(
      expect.objectContaining({
        code: 'ERR_REQUIRE_ESM',
        message: expect.stringContaining('concurrent'),
      }),
    );
  });

  testWithVmEsm(
    'unwraps a "module.exports" named export instead of returning the raw namespace',
    async () => {
      const {context, esmRegistry, loader} = makeLoader();
      const unwrapped = {fromModuleExports: true};
      const synth = new SyntheticModule(
        ['module.exports', 'named'],
        function () {
          this.setExport('module.exports', unwrapped);
          this.setExport('named', 'should-be-invisible');
        },
        {context, identifier: '/m.mjs'},
      );
      await synth.link(() => {
        throw new Error('no deps');
      });
      await synth.evaluate();
      esmRegistry.set(M_KEY, synth);
      const result = loader.requireEsmModule<any>('/m.mjs');
      expect(result).toBe(unwrapped);
    },
  );

  testWithVmEsm(
    'reuses the outer instance of a manual mock during isolation',
    async () => {
      const {context, esmRegistry, loader, stubs} = makeLoader();
      const outer = new SyntheticModule(
        ['marker'],
        function () {
          this.setExport('marker', 'outer');
        },
        {context, identifier: '/__mocks__/pkg.mjs'},
      );
      await outer.link(() => {
        throw new Error('no deps');
      });
      await outer.evaluate();
      stubs.registries.getOuterEsmModule = jest.fn(() => outer);

      const result = loader.requireEsmModule<any>(
        '/__mocks__/pkg.mjs',
        '/from.js',
        false,
        'pkg',
        true,
      );
      expect(result).toBe(outer.namespace);
      expect(stubs.registries.getOuterEsmModule).toHaveBeenCalledWith(
        '/__mocks__/pkg.mjs',
      );
      expect(esmRegistry.size).toBe(0);
    },
  );

  test('throws ERR_REQUIRE_ASYNC_MODULE for an outer manual mock with top-level await', () => {
    const {loader, stubs} = makeLoader();
    stubs.registries.getOuterEsmModule = jest.fn(
      () =>
        ({
          hasAsyncGraph: () => true,
          identifier: '/__mocks__/pkg.mjs',
          status: 'evaluated',
        }) as unknown as SyntheticModule,
    );
    expect(() =>
      loader.requireEsmModule(
        '/__mocks__/pkg.mjs',
        '/from.js',
        false,
        'pkg',
        true,
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'ERR_REQUIRE_ASYNC_MODULE',
        message: expect.stringContaining('top-level await'),
      }),
    );
  });
});

describe('EsmLoader.loadAndEvaluate while another import of the module is pending', () => {
  async function startPendingImport() {
    const mutexes = new Map<string, Promise<void>>();
    const transform = Promise.withResolvers<string>();
    let isContextDropped = false;
    const context = createContext({});
    const {loader, stubs} = makeLoader({
      environment: {
        getVmContext: () => (isContextDropped ? null : context),
      } as unknown as JestEnvironment,
      resolution: {
        canResolveSync: jest.fn(() => true),
        hasDistinctAsyncResolver: jest.fn(() => false),
        isCoreModule: jest.fn(() => false),
        resolveEsmAsync: jest.fn(async (_from, name) => name),
      } as unknown as jest.Mocked<Resolution>,
      transformCache: {
        awaitMutex: jest.fn((key: string) => mutexes.get(key)),
        canTransformSync: jest.fn(() => false),
        clearMutex: jest.fn((key: string) => {
          mutexes.delete(key);
        }),
        hasMutex: jest.fn((key: string) => mutexes.has(key)),
        setMutex: jest.fn((key: string, mutex: Promise<void>) => {
          mutexes.set(key, mutex);
        }),
        transformAsync: jest.fn(() => transform.promise),
      } as unknown as jest.Mocked<TransformCache>,
    });
    const pendingImport = loader.loadAndEvaluate('/test.js', '/m.mjs');
    await new Promise(resolve => setImmediate(resolve));
    expect(mutexes.size).toBe(1);

    return {
      dropContext: () => {
        isContextDropped = true;
      },
      finishTransform: () => transform.resolve('export const x = 1;'),
      loader,
      pendingImport,
      stubs,
    };
  }

  testWithVmEsm(
    'shares the pending module when the environment no longer has a context',
    async () => {
      const {dropContext, finishTransform, loader, pendingImport} =
        await startPendingImport();
      dropContext();

      const secondImport = loader.loadAndEvaluate('/test.js', '/m.mjs');
      finishTransform();

      const module = await pendingImport;
      expect(module).toMatchObject({namespace: {x: 1}, status: 'evaluated'});
      expect(await secondImport).toBe(module);
    },
  );

  testWithSyncEsm('throws when the runtime has been torn down', async () => {
    const {dropContext, finishTransform, loader, pendingImport, stubs} =
      await startPendingImport();
    stubs.testState.teardown();
    dropContext();

    const secondImport = loader.loadAndEvaluate('/test.js', '/m.mjs');
    finishTransform();

    await expect(secondImport).rejects.toThrow(
      'You are trying to `import` a file after the Jest environment has been torn down.',
    );
    await pendingImport;
  });
});

describe('EsmLoader.dynamicImportFromCjs (legacy linkAndEvaluate)', () => {
  testWithVmEsm(
    'rethrows the original error when the resolved module is errored',
    async () => {
      // Regression: `linkAndEvaluateModule` used to fall through on
      // `'errored'` and return the module silently; the caller's downstream
      // `.namespace` access would then surface a less-helpful
      // `ERR_VM_MODULE_STATUS` instead of the original evaluation error.
      const {context, esmRegistry, loader} = makeLoader();
      const errored = new SyntheticModule(
        ['x'],
        () => {
          throw new Error('original eval error');
        },
        {context, identifier: '@jest/globals/from.mjs'},
      );
      await errored.link(() => {
        throw new Error('no deps');
      });
      await errored.evaluate().catch(() => {});
      expect(errored.status).toBe('errored');

      // `resolveModule`'s `@jest/globals` branch returns this directly from the
      // registry, so `dynamicImportFromCjs` ends up calling
      // `linkAndEvaluateModule(errored)` - exactly the path the new guard
      // protects.
      esmRegistry.set('@jest/globals/from.mjs', errored);

      await expect(
        loader.dynamicImportFromCjs('@jest/globals', 'from.mjs', context),
      ).rejects.toThrow('original eval error');
    },
  );
});

function makeMockLoader(factory: () => unknown) {
  const registries = new ModuleRegistries(module => module.namespace);
  const {context, loader, stubs} = makeLoader({
    mockState: {
      getEsmFactory: jest.fn(() => factory),
      shouldMockEsmAsync: jest.fn(async () => ({
        moduleID: 'mock-id',
        shouldMock: true,
      })),
      shouldMockEsmSync: jest.fn(() => ({
        moduleID: 'mock-id',
        shouldMock: true,
      })),
    } as unknown as jest.Mocked<MockState>,
    registries: registries as jest.Mocked<ModuleRegistries>,
  });
  return {
    importMock: () =>
      loader.dynamicImportFromCjs('./mock.mjs', '/test.js', context),
    loader,
    registries,
    stubs,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });
  return {promise, reject, resolve};
}

describe('EsmLoader async mock cache', () => {
  for (const asyncFactory of [false, true]) {
    testWithVmEsm(
      `shares concurrent imports with a ${asyncFactory ? 'async' : 'sync'} factory`,
      async () => {
        const factory = jest.fn(() => {
          const exports = {token: {}};
          return asyncFactory ? Promise.resolve(exports) : exports;
        });
        const {importMock, registries} = makeMockLoader(factory);
        const [first, second] = await Promise.all([importMock(), importMock()]);

        expect(factory).toHaveBeenCalledTimes(1);
        expect(first).toBe(second);
        expect(first.namespace).toBe(second.namespace);
        expect(await importMock()).toBe(first);
        expect(registries.getModuleMock('mock-id')).toBe(first);
      },
    );
  }

  testWithVmEsm(
    'shares factory rejection and allows a later retry',
    async () => {
      const exports = deferred<{token: object}>();
      const started = deferred<void>();
      const failure = new Error('factory failed');
      const factory = jest
        .fn<() => Promise<{token: object}>>()
        .mockImplementationOnce(() => {
          started.resolve();
          return exports.promise;
        })
        .mockResolvedValue({token: {}});
      const {importMock, registries} = makeMockLoader(factory);
      const imports = Promise.allSettled([importMock(), importMock()]);
      await started.promise;
      exports.reject(failure);

      const results = await imports;
      expect(results.map(result => result.status)).toEqual([
        'rejected',
        'rejected',
      ]);
      for (const result of results) {
        if (result.status === 'rejected') expect(result.reason).toBe(failure);
      }
      expect(factory).toHaveBeenCalledTimes(1);
      expect(registries.hasModuleMock('mock-id')).toBe(false);
      const retried = await importMock();
      expect(retried.namespace).toHaveProperty('token', {});
      expect(factory).toHaveBeenCalledTimes(2);
    },
  );

  for (const rejectOldFactory of [false, true]) {
    testWithVmEsm(
      `does not ${rejectOldFactory ? 'delete' : 'overwrite'} a newer mock after reset`,
      async () => {
        const exports = deferred<{generation: number}>();
        const started = deferred<void>();
        const factory = jest
          .fn<() => Promise<{generation: number}>>()
          .mockImplementationOnce(() => {
            started.resolve();
            return exports.promise;
          })
          .mockResolvedValue({generation: 2});
        const {importMock, registries} = makeMockLoader(factory);
        const old = importMock();
        const oldResult = Promise.allSettled([old]);
        await started.promise;
        registries.clearForReset();
        const current = await importMock();

        if (rejectOldFactory) {
          exports.reject(new Error('old factory failed'));
        } else {
          exports.resolve({generation: 1});
        }
        await oldResult;

        const latest = await importMock();
        expect(latest.namespace).toHaveProperty('generation', 2);
        expect(latest).toBe(current);
        expect(factory).toHaveBeenCalledTimes(2);
      },
    );
  }

  testWithVmEsm(
    'keeps a pending isolated mock in its original registry',
    async () => {
      const exports = deferred<{generation: number}>();
      const started = deferred<void>();
      const factory = jest
        .fn<() => Promise<{generation: number}>>()
        .mockImplementationOnce(() => {
          started.resolve();
          return exports.promise;
        })
        .mockResolvedValue({generation: 2});
      const {importMock, registries} = makeMockLoader(factory);
      registries.enterIsolated('isolateModulesAsync');
      const isolated = importMock();
      await started.promise;
      registries.exitIsolated();
      exports.resolve({generation: 1});
      const isolatedModule = await isolated;

      expect(registries.hasModuleMock('mock-id')).toBe(false);
      const outer = await importMock();
      expect(outer).not.toBe(isolatedModule);
      expect(outer.namespace).toHaveProperty('generation', 2);
      expect(factory).toHaveBeenCalledTimes(2);
    },
  );

  for (const isolatedFallback of [false, true]) {
    testWithSyncEsm(
      `does not invoke an immediately rejecting factory twice on ${isolatedFallback ? 'isolated' : 'outer'} async fallback`,
      async () => {
        const failure = new Error('factory failed immediately');
        const factory = jest.fn<() => Promise<{token: object}>>(async () => {
          throw failure;
        });
        const {importMock, loader, registries, stubs} = makeMockLoader(factory);
        stubs.resolution.resolveEsmAsync = jest.fn(async () => '/entry.mjs');
        stubs.resolution.hasDistinctAsyncResolver = jest.fn(() => false);
        stubs.transformCache.transform.mockReturnValue("import './mock.mjs';");
        stubs.transformCache.setMutex = jest.fn();
        stubs.transformCache.clearMutex = jest.fn();
        if (isolatedFallback) {
          stubs.mockState.shouldMockEsmAsync.mockImplementation(async () => {
            registries.enterIsolated('isolateModulesAsync');
            return {moduleID: 'mock-id', shouldMock: true};
          });
        }

        await expect(
          loader.loadAndEvaluate('/test.js', '/entry.mjs'),
        ).rejects.toBe(failure);
        expect(factory).toHaveBeenCalledTimes(1);
        if (isolatedFallback) {
          registries.exitIsolated();
          stubs.mockState.shouldMockEsmAsync.mockResolvedValue({
            moduleID: 'mock-id',
            shouldMock: true,
          });
        }
        expect(registries.hasModuleMock('mock-id')).toBe(false);
        factory.mockResolvedValueOnce({token: {}});
        expect((await importMock()).namespace).toHaveProperty('token', {});
        expect(factory).toHaveBeenCalledTimes(2);
      },
    );
  }

  testWithVmEsm(
    'evicts a rejected async factory started by a synchronous require',
    async () => {
      const failure = new Error('factory failed immediately');
      const factory = jest.fn(async () => {
        throw failure;
      });
      const {loader, registries, stubs} = makeMockLoader(factory);
      stubs.transformCache.transform.mockReturnValue("import './mock.mjs';");

      expect(() =>
        loader.tryLoadGraphSync('/entry.mjs', '', 'sync-required'),
      ).toThrow(expect.objectContaining({code: 'ERR_REQUIRE_ASYNC_MODULE'}));
      await expect(registries.getModuleMock('mock-id')).rejects.toBe(failure);
      expect(registries.hasModuleMock('mock-id')).toBe(false);
      expect(factory).toHaveBeenCalledTimes(1);
    },
  );

  testWithVmEsm(
    'promotes an async factory started by the sync graph after it settles',
    async () => {
      const registries = new ModuleRegistries(module => module.namespace);
      const factory = jest.fn(async () => ({token: {}}));
      const {loader, stubs} = makeLoader({
        mockState: {
          getEsmFactory: jest.fn(() => factory),
          getEsmModuleId: jest.fn(() => 'mid'),
          shouldMockEsmSync: jest.fn(() => ({
            moduleID: 'mid',
            shouldMock: true,
          })),
        } as unknown as jest.Mocked<MockState>,
        registries: registries as jest.Mocked<ModuleRegistries>,
      });
      stubs.transformCache.transform.mockReturnValue(
        "import './dep.mjs'; globalThis.__loaded = true;",
      );
      expect(loader.tryLoadGraphSync('/entry.mjs', '', 'sync-preferred')).toBe(
        LOAD_ASYNC,
      );
      const pending = registries.getModuleMock('mid');
      expect(pending).toBeInstanceOf(Promise);
      const resolved = await pending;
      expect(registries.getModuleMock('mid')).not.toBeInstanceOf(Promise);
      expect(registries.getModuleMock('mid')).toBe(resolved);
      invariant(resolved, 'mock should have resolved');
      expect(resolved.status).toBe('evaluated');
      expect(loader.requireEsmMock('/test.js', './dep.mjs', './dep.mjs')).toBe(
        resolved.namespace,
      );
      expect(factory).toHaveBeenCalledTimes(1);
    },
  );
});

describe('requireResultFromModule', () => {
  test('hands out the raw namespace when sync evaluation is unavailable', () => {
    const {stubs} = makeLoader();
    jest.isolateModules(() => {
      jest.doMock('../nodeCapabilities', () => ({
        ...jest.requireActual<typeof import('../nodeCapabilities')>(
          '../nodeCapabilities',
        ),
        supportsSyncEvaluate: false,
      }));
      const {EsmLoader: GatedEsmLoader} = require('../EsmLoader');
      const loader = new GatedEsmLoader({
        cjsExportsCache: stubs.cjsExportsCache,
        coreModule: stubs.coreModule,
        environment: stubs.environment,
        fileCache: stubs.fileCache,
        jestGlobals: stubs.jestGlobals,
        mockState: stubs.mockState,
        registries: stubs.registries,
        requireModule: stubs.requireModule,
        requireModuleOrMock: stubs.requireModuleOrMock,
        resolution: stubs.resolution,
        shouldLoadAsEsm: stubs.shouldLoadAsEsm,
        testPath: '/test.js',
        testState: stubs.testState,
        transformCache: stubs.transformCache,
      });
      const namespace = {default: 'D', x: 1};
      const module = {
        identifier: '/m.mjs',
        namespace,
        status: 'evaluated',
      };
      expect(loader.requireResultFromModule(module)).toBe(namespace);
    });
  });
});
