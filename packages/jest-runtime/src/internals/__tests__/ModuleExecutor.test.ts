/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import nodeVm, {createContext} from 'node:vm';
import type {Jest, JestEnvironment} from '@jest/environment';
import {makeProjectConfig, testWithVmEsm} from '@jest/test-utils';
import type {RequireBuilder} from '../cjsRequire';
import type {JestGlobals} from '../JestGlobals';
import {
  CjsParseError,
  ModuleExecutor,
  type ModuleExecutorOptions,
} from '../ModuleExecutor';
import type {Resolution} from '../Resolution';
import {TestMainModule} from '../TestMainModule';
import {runtimeSupportsVmModules} from '../nodeCapabilities';
import type {TransformCache} from '../TransformCache';

describe('CjsParseError', () => {
  test('is identified by instanceof', () => {
    const cause = new Error('boom');
    const error = new CjsParseError(cause);
    expect(error).toBeInstanceOf(CjsParseError);
    expect(error.cause).toBe(cause);
    expect(error.message).toBe('boom');
  });

  test('plain Error is not a CjsParseError', () => {
    expect(new Error('boom')).not.toBeInstanceOf(CjsParseError);
  });
});

describe('ModuleExecutor', () => {
  function makeExecutor(
    overrides: Partial<ConstructorParameters<typeof ModuleExecutor>[0]> = {},
  ) {
    const noopRequire = (() => undefined) as unknown as NodeJS.Require;
    return new ModuleExecutor({
      config: makeProjectConfig({
        injectGlobals: true,
        sandboxInjectedGlobals: [],
      }),
      dynamicImport: jest.fn<ModuleExecutorOptions['dynamicImport']>(),
      environment: {global: {}} as JestEnvironment,
      jestGlobals: {
        jestObjectFor: () => ({}) as Jest,
      } as unknown as JestGlobals,
      requireBuilder: {for: () => noopRequire} as unknown as RequireBuilder,
      resolution: {} as unknown as Resolution,
      testMainModule: new TestMainModule(),
      testPath: '/test.js',
      transformCache: {} as unknown as TransformCache,
      ...overrides,
    });
  }

  describe('injectedModuleParameters', () => {
    test('default set + jest', () => {
      const executor = makeExecutor();
      expect(executor.injectedModuleParameters).toEqual([
        'module',
        'exports',
        'require',
        '__dirname',
        '__filename',
        'jest',
      ]);
    });

    test('omits jest when injectGlobals=false', () => {
      const executor = makeExecutor({
        config: makeProjectConfig({
          injectGlobals: false,
          sandboxInjectedGlobals: [],
        }),
      });
      expect(executor.injectedModuleParameters).not.toContain('jest');
    });

    test('appends sandboxInjectedGlobals', () => {
      const executor = makeExecutor({
        config: makeProjectConfig({
          injectGlobals: true,
          sandboxInjectedGlobals: ['Math', 'Reflect'],
        }),
      });
      expect(executor.injectedModuleParameters).toEqual([
        'module',
        'exports',
        'require',
        '__dirname',
        '__filename',
        'jest',
        'Math',
        'Reflect',
      ]);
    });
  });

  describe('getCurrentlyExecutingManualMock', () => {
    test('starts null', () => {
      const executor = makeExecutor();
      expect(executor.getCurrentlyExecutingManualMock()).toBeNull();
    });
  });

  function makeCompilingExecutor(
    overrides: Partial<ConstructorParameters<typeof ModuleExecutor>[0]> = {},
  ) {
    const context = createContext({});
    return makeExecutor({
      environment: {
        getVmContext: () => context,
        global: {},
      } as unknown as JestEnvironment,
      resolution: {
        getGlobalPaths: () => [],
        getModulePaths: () => [],
        isCoreModule: () => false,
      } as unknown as Resolution,
      ...overrides,
    });
  }

  describe('containsModuleSyntax', () => {
    test.each([
      ['an import statement', "import a from 'a';"],
      ['an export statement', 'export const a = 1;'],
      ['import.meta inside a call', 'console.log(import.meta.url);'],
      [
        'import.meta in a declaration of a variable named jest',
        'const jest = import.meta.jest;',
      ],
    ])('is true for %s', (_name, source) => {
      expect(
        makeCompilingExecutor().containsModuleSyntax(source, '/m.js'),
      ).toBe(true);
    });

    test.each([
      ['CommonJS', "exports.a = require('a');"],
      ['a syntax error that is not ESM syntax', 'const a = ;'],
      ['ESM syntax in a string', "exports.a = 'import.meta';"],
      [
        'CommonJS that declares a variable named jest',
        'const jest = 1; exports.a = jest;',
      ],
    ])('is false for %s', (_name, source) => {
      expect(
        makeCompilingExecutor().containsModuleSyntax(source, '/m.js'),
      ).toBe(false);
    });

    testWithVmEsm('is true for top-level await', () => {
      expect(
        makeCompilingExecutor().containsModuleSyntax(
          'await Promise.resolve();',
          '/m.js',
        ),
      ).toBe(true);
    });

    testWithVmEsm(
      'is true for top-level await in a declaration of a variable named jest',
      () => {
        expect(
          makeCompilingExecutor().containsModuleSyntax(
            "const {jest} = await import('@jest/globals');",
            '/m.js',
          ),
        ).toBe(true);
      },
    );

    testWithVmEsm('is true for a redeclared CommonJS variable', () => {
      expect(
        makeCompilingExecutor().containsModuleSyntax(
          'const require = 1;',
          '/m.js',
        ),
      ).toBe(true);
    });

    testWithVmEsm(
      'is false for top-level await next to another syntax error',
      () => {
        expect(
          makeCompilingExecutor().containsModuleSyntax(
            'await Promise.resolve(); const a = ;',
            '/m.js',
          ),
        ).toBe(false);
      },
    );
  });

  describe('exec', () => {
    test('bails early when environment.global is null (env disposed)', () => {
      const executor = makeExecutor({
        environment: {global: null} as unknown as JestEnvironment,
      });
      const localModule = {
        children: [],
        exports: {},
        filename: '/m.js',
        id: '/m.js',
        isPreloading: false,
        loaded: false,
        path: '/',
      };
      // Should not throw and should not mutate `loaded` (the caller sets it).
      expect(() =>
        executor.exec(localModule, undefined, new Map(), null, undefined),
      ).not.toThrow();
      expect(localModule.exports).toEqual({});
    });

    test('runs the transformed source, not an earlier source probed under the same filename', () => {
      const executor = makeCompilingExecutor({
        transformCache: {
          transform: () => "module.exports = 'executed';",
        } as unknown as TransformCache,
      });
      executor.containsModuleSyntax("module.exports = 'probed';", '/m.js');
      const localModule = {
        children: [],
        exports: {},
        filename: '/m.js',
        id: '/m.js',
        isPreloading: false,
        loaded: false,
        path: '/',
      };

      executor.exec(localModule, undefined, new Map(), null, undefined);

      expect(localModule.exports).toBe('executed');
    });
  });

  const testWithoutVmModules = runtimeSupportsVmModules ? test.skip : test;

  describe('dynamic import in a CommonJS file', () => {
    const testEachWithVmEsm = runtimeSupportsVmModules
      ? test.each
      : test.skip.each;

    function execWithDynamicImport(source: string) {
      const dynamicImport = jest.fn<ModuleExecutorOptions['dynamicImport']>();
      const executor = makeCompilingExecutor({
        dynamicImport,
        transformCache: {transform: () => source} as unknown as TransformCache,
      });
      const localModule = {
        children: [],
        exports: {} as unknown,
        filename: '/m.js',
        id: '/m.js',
        isPreloading: false,
        loaded: false,
        path: '/',
      };
      executor.exec(localModule, undefined, new Map(), null, undefined);
      return {dynamicImport, exports: localModule.exports};
    }

    testEachWithVmEsm([
      ['a call', "import('a')"],
      ['a call after a space', "import ('a')"],
      ['a call after a line break', "import\n('a')"],
      ['a call after a comment', "import/* a */('a')"],
      // The imports are split so that only the way to run the string matches.
      ['eval', "eval('imp' + 'ort(\"a\")')"],
      ['new Function', "new Function('return imp' + 'ort(\"a\")')()"],
      [
        'the constructor of an async function',
        "(async () => {}).constructor('return imp' + 'ort(\"a\")')()",
      ],
      [
        'a variable named AsyncFunction',
        "(AsyncFunction => new AsyncFunction('return imp' + 'ort(\"a\")')())((async () => {})['constructor'])",
      ],
    ])('goes through Jest for %s', async (_name, expression) => {
      const {dynamicImport, exports} = execWithDynamicImport(
        `module.exports = ${expression};`,
      );
      // The import fails because the mock does not return a module.
      await expect(exports).rejects.toMatchObject({
        code: 'ERR_VM_MODULE_NOT_MODULE',
      });

      expect(dynamicImport).toHaveBeenCalledTimes(1);
      expect(dynamicImport.mock.calls[0][0]).toBe('a');
      expect(dynamicImport.mock.calls[0][1]).toBe('/m.js');
    });

    function getImportCallbacks(source: string) {
      const compileFunction = jest.spyOn(nodeVm, 'compileFunction');
      try {
        execWithDynamicImport(source);
        return compileFunction.mock.calls.map(
          call => call[2]?.importModuleDynamically,
        );
      } finally {
        compileFunction.mockRestore();
      }
    }

    // `import.source()` is a syntax error in some supported versions of Node.
    testEachWithVmEsm([
      ['with an import call', "import('a')", true],
      ['with a source phase import', "/* import.source('a') */", true],
      ['without an import', "require('a')", false],
      ['with import in a name', 'importFile(imports.a)', false],
      ['with a check for a function', 'module instanceof Function', false],
      ['with the name of a constructor', 'module.constructor.name', false],
    ])(
      'only gets a callback when the file can import: %s',
      (_name, source, hasCallback) => {
        expect(
          getImportCallbacks(`module.exports = () => { ${source} };`),
        ).toEqual([hasCallback ? expect.any(Function) : undefined]);
      },
    );

    testWithoutVmModules('always gets a callback without vm modules', () => {
      expect(getImportCallbacks('module.exports = 1;')).toEqual([
        expect.any(Function),
      ]);
    });
  });

  // Without vm modules nothing can load the file as an ES module.
  describe('exec of an untransformed ES module without vm modules', () => {
    const requireEsmError = expect.objectContaining({code: 'ERR_REQUIRE_ESM'});

    // Each test file gets its own executor, so an executor stands for a test
    // file.
    function execIn(
      filename: string,
      source: string,
      overrides: Partial<ModuleExecutorOptions> = {},
    ) {
      const executor = makeCompilingExecutor({
        resolution: {
          getGlobalPaths: () => [],
          getModulePaths: () => [],
          isCoreModule: () => false,
          isExplicitlyCommonjs: () => false,
        } as unknown as Resolution,
        transformCache: {transform: () => source} as unknown as TransformCache,
        ...overrides,
      });
      const localModule = {
        children: [],
        exports: {},
        filename,
        id: filename,
        isPreloading: false,
        loaded: false,
        path: '/',
      };
      return executor.exec(localModule, undefined, new Map(), null, undefined);
    }

    testWithoutVmModules('compiles the file once for all test files', () => {
      const source = 'export default 1;';
      expect(() => execIn('/esm-once.js', source)).toThrow(requireEsmError);
      // A compile in something that is not a vm context throws a TypeError.
      const notAContext = {
        getVmContext: () => ({}),
        global: {},
      } as unknown as JestEnvironment;

      expect(() =>
        execIn('/esm-once.js', source, {environment: notAContext}),
      ).toThrow(requireEsmError);
    });

    testWithoutVmModules(
      'compiles the file again when its code differs',
      () => {
        expect(() => execIn('/esm-edited.js', 'export default 1;')).toThrow(
          requireEsmError,
        );

        expect(execIn('/esm-edited.js', 'module.exports = 1;')).toBe('loaded');
      },
    );

    testWithoutVmModules(
      'reports the syntax error once the file is marked as CommonJS',
      () => {
        const source = 'export default 1;';
        expect(() => execIn('/esm-marked.js', source)).toThrow(requireEsmError);

        // The `type` in its package.json changed, but not the file.
        expect(() =>
          execIn('/esm-marked.js', source, {
            resolution: {
              getGlobalPaths: () => [],
              getModulePaths: () => [],
              isCoreModule: () => false,
              isExplicitlyCommonjs: () => true,
            } as unknown as Resolution,
          }),
        ).toThrow("Unexpected token 'export'");
      },
    );

    testWithoutVmModules('does not remember other failures', () => {
      const source = "throw new Error('failed while running');";
      expect(() => execIn('/cjs-throws.js', source)).toThrow(
        'failed while running',
      );
      expect(() => execIn('/cjs-throws.js', source)).toThrow(
        'failed while running',
      );
    });
  });
});
