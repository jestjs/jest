/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import * as fs from 'graceful-fs';
import {type IModuleMap, ModuleMap} from 'jest-haste-map';
import {tmpdir} from 'os';
import * as path from 'path';
import {pathToFileURL} from 'url';

import userResolver from '../__mocks__/userResolver';
import userResolverAsync from '../__mocks__/userResolverAsync';
import defaultResolver, {defaultAsyncResolver} from '../defaultResolver';
import nodeModulesPaths from '../nodeModulesPaths';
import Resolver, {preloadResolver} from '../resolver';
import type {ResolverConfig} from '../types';

jest.mock('../__mocks__/userResolver').mock('../__mocks__/userResolverAsync');

const mockUserResolver = jest.mocked(userResolver);
const mockUserResolverAsync = jest.mocked(userResolverAsync);

beforeEach(() => {
  mockUserResolver.mockClear();
  mockUserResolverAsync.async.mockClear();

  Resolver.clearDefaultResolverCache();
});

describe('isCoreModule', () => {
  it('returns false if `hasCoreModules` is false.', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      hasCoreModules: false,
    } as ResolverConfig);
    const isCore = resolver.isCoreModule('assert');
    expect(isCore).toBe(false);
  });

  it('returns true if `hasCoreModules` is true and `moduleName` is a core module.', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const isCore = resolver.isCoreModule('assert');
    expect(isCore).toBe(true);
  });

  it('returns false if `hasCoreModules` is true and `moduleName` is not a core module.', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const isCore = resolver.isCoreModule('not-a-core-module');
    expect(isCore).toBe(false);
  });

  it('returns false if `hasCoreModules` is true and `moduleNameMapper` alias a module same name with core module', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      moduleNameMapper: [
        {
          moduleName: '$1',
          regex: /^constants$/,
        },
      ],
    } as ResolverConfig);
    const isCore = resolver.isCoreModule('constants');
    expect(isCore).toBe(false);
  });

  it('returns true if using `node:` URLs and `moduleName` is a core module.', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const isCore = resolver.isCoreModule('node:assert');
    expect(isCore).toBe(true);
  });

  it('returns false if using `node:` URLs and `moduleName` is not a core module.', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const isCore = resolver.isCoreModule('node:not-a-core-module');
    expect(isCore).toBe(false);
  });

  it('scans the moduleNameMapper once per specifier', () => {
    const regex = /^constants$/;
    const regexTest = jest.spyOn(regex, 'test');
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      moduleNameMapper: [{moduleName: '$1', regex}],
    } as ResolverConfig);

    expect(resolver.isCoreModule('constants')).toBe(false);
    expect(resolver.isCoreModule('constants')).toBe(false);

    expect(regexTest).toHaveBeenCalledTimes(1);
  });
});

describe('findNodeModule', () => {
  it('is possible to override the default resolver with an ES module', async () => {
    const resolver = require.resolve('../__mocks__/userResolverEsm');

    // As `normalize` and the test worker's `setup` do, before resolving.
    await preloadResolver(resolver);

    const newPath = Resolver.findNodeModule('test', {
      basedir: '/',
      extensions: ['js'],
      moduleDirectory: ['node_modules'],
      resolver,
    });

    expect(newPath).toBe('module');
  });

  it('should resolve builtin modules as-is', () => {
    expect(
      Resolver.findNodeModule('url', {
        basedir: __dirname,
      }),
    ).toBe('url');
    expect(
      Resolver.findNodeModule('node:url', {
        basedir: __dirname,
      }),
    ).toBe('node:url');
    expect(
      Resolver.findNodeModule('url/', {
        basedir: __dirname,
      }),
    ).toBe(path.resolve('node_modules/url/url.js'));
  });

  it('is possible to override the default resolver', () => {
    const cwd = process.cwd();
    const resolvedCwd = fs.realpathSync(cwd) || cwd;
    const nodePaths = process.env.NODE_PATH
      ? process.env.NODE_PATH.split(path.delimiter)
          .filter(Boolean)
          .map(p => path.resolve(resolvedCwd, p))
      : null;

    mockUserResolver.mockImplementation(() => 'module');

    const newPath = Resolver.findNodeModule('test', {
      basedir: '/',
      conditions: ['conditions, woooo'],
      extensions: ['js'],
      moduleDirectory: ['node_modules'],
      paths: ['/something'],
      resolver: require.resolve('../__mocks__/userResolver'),
    });

    expect(newPath).toBe('module');
    expect(mockUserResolver.mock.calls[0][0]).toBe('test');
    expect(mockUserResolver.mock.calls[0][1]).toStrictEqual({
      basedir: '/',
      conditions: ['conditions, woooo'],
      defaultAsyncResolver,
      defaultResolver,
      extensions: ['js'],
      moduleDirectory: ['node_modules'],
      paths: [...(nodePaths || []), '/something'],
      rootDir: undefined,
    });
  });

  it('supports file URLs', () => {
    const path = pathToFileURL(__filename).href;
    const newPath = Resolver.findNodeModule(path, {
      basedir: '/',
    });

    expect(newPath).toBe(__filename);
  });

  describe('conditions', () => {
    const conditionsRoot = path.resolve(__dirname, '../__mocks__/conditions');

    test('resolves without exports, just main', () => {
      const result = Resolver.findNodeModule('main', {
        basedir: conditionsRoot,
        conditions: ['require'],
      });

      expect(result).toEqual(
        path.resolve(conditionsRoot, './node_modules/main/file.js'),
      );
    });

    test('resolves with import', () => {
      const result = Resolver.findNodeModule('exports', {
        basedir: conditionsRoot,
        conditions: ['import'],
      });

      expect(result).toEqual(
        path.resolve(conditionsRoot, './node_modules/exports/import.js'),
      );
    });

    test('resolves with require', () => {
      const result = Resolver.findNodeModule('exports', {
        basedir: conditionsRoot,
        conditions: ['require'],
      });

      expect(result).toEqual(
        path.resolve(conditionsRoot, './node_modules/exports/require.js'),
      );
    });

    test('gets default when nothing is passed', () => {
      const result = Resolver.findNodeModule('exports', {
        basedir: conditionsRoot,
        conditions: [],
      });

      expect(result).toEqual(
        path.resolve(conditionsRoot, './node_modules/exports/default.js'),
      );
    });

    test('respects order in package.json, not conditions', () => {
      const resultImport = Resolver.findNodeModule('exports', {
        basedir: conditionsRoot,
        conditions: ['import', 'require'],
      });
      const resultRequire = Resolver.findNodeModule('exports', {
        basedir: conditionsRoot,
        conditions: ['require', 'import'],
      });

      expect(resultImport).toEqual(resultRequire);
    });

    test('supports nested paths', () => {
      const result = Resolver.findNodeModule('exports/nested', {
        basedir: conditionsRoot,
        conditions: [],
      });

      expect(result).toEqual(
        path.resolve(conditionsRoot, './node_modules/exports/nestedDefault.js'),
      );
    });

    test('supports nested paths with wildcard and no extension', () => {
      const result = Resolver.findNodeModule('exports/directory/file', {
        basedir: conditionsRoot,
        conditions: [],
      });

      expect(result).toEqual(
        path.resolve(
          conditionsRoot,
          './node_modules/exports/some-other-directory/file.js',
        ),
      );
    });

    test('supports nested conditions', () => {
      const resultRequire = Resolver.findNodeModule('exports/deeplyNested', {
        basedir: conditionsRoot,
        conditions: ['require'],
      });
      const resultDefault = Resolver.findNodeModule('exports/deeplyNested', {
        basedir: conditionsRoot,
        conditions: [],
      });

      expect(resultRequire).toEqual(
        path.resolve(conditionsRoot, './node_modules/exports/nestedRequire.js'),
      );

      expect(resultDefault).toEqual(
        path.resolve(conditionsRoot, './node_modules/exports/nestedDefault.js'),
      );
    });

    test('supports separate directory path', () => {
      const result = Resolver.findNodeModule('exports/directory/file.js', {
        basedir: conditionsRoot,
        conditions: [],
      });

      expect(result).toEqual(
        path.resolve(
          conditionsRoot,
          './node_modules/exports/some-other-directory/file.js',
        ),
      );
    });
  });

  describe('self-reference', () => {
    const selfRefRoot = path.resolve(__dirname, '../__mocks__/self-ref');

    test('supports self-reference', () => {
      const result = Resolver.findNodeModule('foo', {
        basedir: path.resolve(selfRefRoot, './foo/index.js'),
        conditions: [],
      });

      expect(result).toEqual(path.resolve(selfRefRoot, './foo/file.js'));
    });

    test('supports nested self-reference', () => {
      const result = Resolver.findNodeModule('foo', {
        basedir: path.resolve(selfRefRoot, './foo/nested/index.js'),
        conditions: [],
      });

      expect(result).toEqual(path.resolve(selfRefRoot, './foo/file.js'));
    });

    test('fails if own pkg.json with different name', () => {
      const result = Resolver.findNodeModule('foo', {
        basedir: path.resolve(
          selfRefRoot,
          './foo/nested-with-own-pkg/index.js',
        ),
        conditions: [],
      });

      expect(result).toBeNull();
    });

    test('fails if own pkg.json with no exports', () => {
      const result = Resolver.findNodeModule('foo-no-exports', {
        basedir: path.resolve(
          selfRefRoot,
          './foo/nested-with-no-exports/index.js',
        ),
        conditions: [],
      });

      expect(result).toBeNull();
    });
  });

  describe('imports', () => {
    const importsRoot = path.resolve(__dirname, '../__mocks__/imports');

    test('supports internal reference', () => {
      const result = Resolver.findNodeModule('#nested', {
        basedir: path.resolve(importsRoot, './foo-import/index.cjs'),
        conditions: ['require'],
      });

      expect(result).toEqual(
        path.resolve(importsRoot, './foo-import/internal.cjs'),
      );
    });

    test('supports external reference', () => {
      const result = Resolver.findNodeModule('#nested', {
        basedir: path.resolve(importsRoot, './foo-import/index.js'),
        conditions: [],
      });

      expect(result).toEqual(
        path.resolve(
          importsRoot,
          './foo-import/node_modules/external-foo/main.js',
        ),
      );
    });

    test('supports nested pattern', () => {
      const result = Resolver.findNodeModule('#nested', {
        basedir: path.resolve(importsRoot, './nested-import/index.cjs'),
        conditions: ['node', 'require'],
      });

      expect(result).toEqual(
        path.resolve(importsRoot, './nested-import/node.cjs'),
      );
    });

    describe('supports array pattern', () => {
      test('resolve to first found', () => {
        const result = Resolver.findNodeModule('#array-import', {
          basedir: path.resolve(importsRoot, './array-import/index.cjs'),
          conditions: ['import'],
        });

        expect(result).toEqual(
          path.resolve(importsRoot, './array-import/node.mjs'),
        );
      });

      test('skip over not met nested condition', () => {
        const result = Resolver.findNodeModule('#array-import', {
          basedir: path.resolve(importsRoot, './array-import/index.cjs'),
          conditions: ['browser'],
        });

        expect(result).toEqual(
          path.resolve(importsRoot, './array-import/browser.cjs'),
        );
      });

      test('match nested condition', () => {
        const result = Resolver.findNodeModule('#array-import', {
          basedir: path.resolve(importsRoot, './array-import/index.cjs'),
          conditions: ['chrome', 'browser'],
        });

        expect(result).toEqual(
          path.resolve(importsRoot, './array-import/chrome.cjs'),
        );
      });
    });

    test('fails for non-existent mapping', () => {
      expect(() => {
        Resolver.findNodeModule('#something-else', {
          basedir: path.resolve(importsRoot, './foo-import/index.js'),
          conditions: [],
        });
      }).toThrow(
        `Package import specifier "#something-else" is not defined in package ${path.join(
          importsRoot,
          'foo-import/package.json',
        )}`,
      );
    });
  });
});

describe('swallowed misses', () => {
  // Counting constructions rather than timing: building the Error is what
  // costs, since it captures a stack the caller throws away.
  async function countErrorsConstructed(
    run: () => unknown | Promise<unknown>,
  ): Promise<number> {
    const OriginalError = globalThis.Error;
    let constructed = 0;
    class CountingError extends OriginalError {
      constructor(...args: ConstructorParameters<ErrorConstructor>) {
        super(...args);
        constructed++;
      }
    }
    globalThis.Error = CountingError as unknown as ErrorConstructor;
    try {
      await run();
    } finally {
      globalThis.Error = OriginalError;
    }
    return constructed;
  }

  const missOptions = {
    basedir: __dirname,
    conditions: ['require', 'node', 'default'],
    extensions: ['.js'],
    moduleDirectory: ['node_modules'],
  };

  it('findNodeModule reports a miss without building an Error', async () => {
    expect(
      Resolver.findNodeModule('not-a-real-package', missOptions),
    ).toBeNull();

    const constructed = await countErrorsConstructed(() =>
      Resolver.findNodeModule('not-a-real-package', missOptions),
    );

    expect(constructed).toBe(0);
  });

  it('findNodeModuleAsync reports a miss without building an Error', async () => {
    await expect(
      Resolver.findNodeModuleAsync('not-a-real-package', missOptions),
    ).resolves.toBeNull();

    const constructed = await countErrorsConstructed(() =>
      Resolver.findNodeModuleAsync('not-a-real-package', missOptions),
    );

    expect(constructed).toBe(0);
  });

  it('still throws for an unresolved internal import', async () => {
    expect(() => Resolver.findNodeModule('#nope', missOptions)).toThrow(
      /#nope/,
    );
    await expect(
      Resolver.findNodeModuleAsync('#nope', missOptions),
    ).rejects.toThrow(/#nope/);
  });
});

describe('findNodeModuleAsync', () => {
  it('is possible to override the default resolver with an ES module', async () => {
    const resolver = require.resolve('../__mocks__/userResolverEsmAsync');

    await preloadResolver(resolver);

    const newPath = await Resolver.findNodeModuleAsync('test', {
      basedir: '/',
      extensions: ['js'],
      moduleDirectory: ['node_modules'],
      resolver,
    });

    expect(newPath).toBe('module');
  });

  it('is possible to override the default resolver', async () => {
    const cwd = process.cwd();
    const resolvedCwd = fs.realpathSync(cwd) || cwd;
    const nodePaths = process.env.NODE_PATH
      ? process.env.NODE_PATH.split(path.delimiter)
          .filter(Boolean)
          .map(p => path.resolve(resolvedCwd, p))
      : null;

    mockUserResolverAsync.async.mockResolvedValue('module');

    const newPath = await Resolver.findNodeModuleAsync('test', {
      basedir: '/',
      conditions: ['conditions, woooo'],
      extensions: ['js'],
      moduleDirectory: ['node_modules'],
      paths: ['/something'],
      resolver: require.resolve('../__mocks__/userResolverAsync'),
    });

    expect(newPath).toBe('module');
    expect(mockUserResolverAsync.async.mock.calls[0][0]).toBe('test');
    expect(mockUserResolverAsync.async.mock.calls[0][1]).toStrictEqual({
      basedir: '/',
      conditions: ['conditions, woooo'],
      defaultAsyncResolver,
      defaultResolver,
      extensions: ['js'],
      moduleDirectory: ['node_modules'],
      paths: [...(nodePaths || []), '/something'],
      rootDir: undefined,
    });
  });

  it('supports file URLs', async () => {
    const path = pathToFileURL(__filename).href;
    const newPath = await Resolver.findNodeModuleAsync(path, {
      basedir: '/',
    });

    expect(newPath).toBe(__filename);
  });
});

describe('resolveModule', () => {
  let moduleMap: IModuleMap;
  beforeEach(() => {
    moduleMap = ModuleMap.create('/');
  });

  it('is possible to resolve node modules', () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const src = require.resolve('../');
    const resolved = resolver.resolveModule(
      src,
      './__mocks__/mockJsDependency',
    );
    expect(resolved).toBe(require.resolve('../__mocks__/mockJsDependency.js'));
  });

  it('uses the default resolver only for lookups with `skipCustomResolver`', () => {
    mockUserResolver.mockImplementation(() => 'module');
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
      resolver: require.resolve('../__mocks__/userResolver'),
    } as ResolverConfig);
    const src = require.resolve('../');
    const name = './__mocks__/mockJsDependency';

    expect(resolver.resolveModule(src, name)).toBe('module');
    expect(resolver.resolveModule(src, name, {skipCustomResolver: true})).toBe(
      require.resolve('../__mocks__/mockJsDependency.js'),
    );
    expect(resolver.resolveModule(src, name)).toBe('module');
  });

  it('uses the default resolver for mapped names with `skipCustomResolver`', () => {
    mockUserResolver.mockImplementation(() => 'module');
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
      moduleNameMapper: [{moduleName: '$1', regex: /^(\.{1,2}\/.*)\.js$/}],
      resolver: require.resolve('../__mocks__/userResolver'),
    } as ResolverConfig);

    expect(
      resolver.resolveModule(
        require.resolve('../'),
        './__mocks__/mockJsDependency.js',
        {skipCustomResolver: true},
      ),
    ).toBe(require.resolve('../__mocks__/mockJsDependency.js'));
  });

  it('is possible to resolve node modules with custom extensions', () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js', '.jsx'],
    } as ResolverConfig);
    const src = require.resolve('../');
    const resolvedJsx = resolver.resolveModule(
      src,
      './__mocks__/mockJsxDependency',
    );
    expect(resolvedJsx).toBe(
      require.resolve('../__mocks__/mockJsxDependency.jsx'),
    );
  });

  it('is possible to resolve node modules with custom extensions and platforms', () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js', '.jsx'],
      platforms: ['native'],
    } as ResolverConfig);
    const src = require.resolve('../');
    const resolvedJsx = resolver.resolveModule(
      src,
      './__mocks__/mockJsxDependency',
    );
    expect(resolvedJsx).toBe(
      require.resolve('../__mocks__/mockJsxDependency.native.jsx'),
    );
  });

  it('is possible to resolve node modules by resolving their realpath', () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const src = path.join(
      path.resolve(__dirname, '../../src/__mocks__/bar/node_modules/'),
      'foo/index.js',
    );
    const resolved = resolver.resolveModule(src, 'dep');
    expect(resolved).toBe(
      require.resolve('../../src/__mocks__/foo/node_modules/dep/index.js'),
    );
  });

  it('is possible to specify custom resolve paths', () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const src = require.resolve('../');
    const resolved = resolver.resolveModule(src, 'mockJsDependency', {
      paths: [
        path.resolve(__dirname, '../../src/__mocks__'),
        path.resolve(__dirname, '../../src/__tests__'),
      ],
    });
    expect(resolved).toBe(require.resolve('../__mocks__/mockJsDependency.js'));
  });

  it('does not confuse directories with files', () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const mocksDirectory = path.resolve(__dirname, '../__mocks__');
    const fooSlashFoo = path.join(mocksDirectory, 'foo/foo.js');
    const fooSlashIndex = path.join(mocksDirectory, 'foo/index.js');

    const resolvedWithSlash = resolver.resolveModule(fooSlashFoo, './');
    const resolvedWithDot = resolver.resolveModule(fooSlashFoo, '.');
    expect(resolvedWithSlash).toBe(fooSlashIndex);
    expect(resolvedWithSlash).toBe(resolvedWithDot);
  });

  it('custom resolver can resolve node modules', () => {
    mockUserResolver.mockImplementation(() => 'module');

    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
      resolver: require.resolve('../__mocks__/userResolver'),
    } as ResolverConfig);
    const src = require.resolve('../');
    resolver.resolveModule(src, 'fs');

    expect(mockUserResolver).toHaveBeenCalled();
    expect(mockUserResolver.mock.calls[0][0]).toBe('fs');
  });

  it('handles unmatched capture groups correctly', () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
      moduleNameMapper: [
        {
          moduleName: './__mocks__/foo$1',
          regex: /^@Foo(\/.*)?$/,
        },
      ],
    } as ResolverConfig);
    const src = require.resolve('../');
    expect(resolver.resolveModule(src, '@Foo')).toBe(
      require.resolve('../__mocks__/foo.js'),
    );
    expect(resolver.resolveModule(src, '@Foo/bar')).toBe(
      require.resolve('../__mocks__/foo/bar/index.js'),
    );
  });
});

describe('mapped module cache', () => {
  const src = require.resolve('../');
  const makeResolver = (resolver?: string) =>
    new Resolver(ModuleMap.create('/'), {
      extensions: ['.js'],
      moduleNameMapper: [{moduleName: '$1', regex: /^mapped\/(.*)$/}],
      resolver,
    } as ResolverConfig);
  let findNodeModule: jest.SpiedFunction<typeof Resolver.findNodeModule>;
  let findNodeModuleAsync: jest.SpiedFunction<
    typeof Resolver.findNodeModuleAsync
  >;

  beforeEach(() => {
    findNodeModule = jest
      .spyOn(Resolver, 'findNodeModule')
      .mockImplementation(name => `/${name}.js`);
    findNodeModuleAsync = jest
      .spyOn(Resolver, 'findNodeModuleAsync')
      .mockImplementation(async name => `/${name}.js`);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('resolves a mapped name once per directory', () => {
    const resolver = makeResolver();

    expect(resolver.resolveStubModuleName(src, 'mapped/a')).toBe('/a.js');
    expect(resolver.resolveStubModuleName(src, 'mapped/a')).toBe('/a.js');
    expect(findNodeModule).toHaveBeenCalledTimes(1);

    resolver.resolveStubModuleName(src, 'mapped/b');
    resolver.resolveStubModuleName('/elsewhere/index.js', 'mapped/a');
    expect(findNodeModule).toHaveBeenCalledTimes(3);
  });

  it('resolves a mapped name once per directory asynchronously', async () => {
    const resolver = makeResolver();
    const resolve = () => resolver.resolveStubModuleNameAsync(src, 'mapped/a');

    await expect(resolve()).resolves.toBe('/a.js');
    await expect(resolve()).resolves.toBe('/a.js');
    expect(findNodeModuleAsync).toHaveBeenCalledTimes(1);
  });

  it('keeps the results for different conditions apart', () => {
    findNodeModule.mockImplementation(
      (name, options) => `/${options.conditions!.join(',')}/${name}.js`,
    );
    const resolver = makeResolver();
    const resolve = (condition: string) =>
      resolver.resolveStubModuleName(src, 'mapped/a', {
        conditions: [condition],
      });

    expect(resolve('require')).toBe('/require/a.js');
    expect(resolve('import')).toBe('/import/a.js');
    expect(resolve('require')).toBe('/require/a.js');
  });

  it('does not cache a mapped name that cannot be resolved', async () => {
    findNodeModule.mockReturnValueOnce(null);
    findNodeModuleAsync.mockResolvedValueOnce(null);
    const resolver = makeResolver();

    expect(() => resolver.resolveStubModuleName(src, 'mapped/a')).toThrow(
      'Could not locate module',
    );
    await expect(
      resolver.resolveStubModuleNameAsync(src, 'mapped/a'),
    ).rejects.toThrow('Could not locate module');
    expect(resolver.resolveStubModuleName(src, 'mapped/a')).toBe('/a.js');
  });

  it('resolves mapped names again after the default resolver cache is cleared', async () => {
    const resolver = makeResolver();
    const resolveSync = () => resolver.resolveStubModuleName(src, 'mapped/a');
    const resolveAsync = () =>
      resolver.resolveStubModuleNameAsync(src, 'mapped/a');
    expect(resolveSync()).toBe('/a.js');

    Resolver.clearDefaultResolverCache();
    findNodeModuleAsync.mockResolvedValue('/moved.js');
    await expect(resolveAsync()).resolves.toBe('/moved.js');

    Resolver.clearDefaultResolverCache();
    findNodeModule.mockReturnValue('/moved-again.js');
    expect(resolveSync()).toBe('/moved-again.js');
  });

  it.each(['sync', 'async'])(
    'keeps the hooks of a custom resolver apart when %s runs first',
    async first => {
      jest.restoreAllMocks();
      const hooks = require('../__mocks__/userResolverDual');
      jest.spyOn(hooks, 'sync').mockReturnValue('/sync.js');
      jest.spyOn(hooks, 'async').mockResolvedValue('/async.js');
      const resolver = makeResolver(
        require.resolve('../__mocks__/userResolverDual'),
      );
      const expectSync = () =>
        expect(resolver.resolveStubModuleName(src, 'mapped/a')).toBe(
          '/sync.js',
        );
      const expectAsync = () =>
        expect(
          resolver.resolveStubModuleNameAsync(src, 'mapped/a'),
        ).resolves.toBe('/async.js');

      if (first === 'sync') {
        expectSync();
        await expectAsync();
      } else {
        await expectAsync();
        expectSync();
      }
    },
  );
});

describe('resolveModuleAsync', () => {
  let moduleMap: IModuleMap;
  beforeEach(() => {
    moduleMap = ModuleMap.create('/');
  });

  it('is possible to resolve node modules', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const src = require.resolve('../');
    const resolved = await resolver.resolveModuleAsync(
      src,
      './__mocks__/mockJsDependency',
    );
    expect(resolved).toBe(require.resolve('../__mocks__/mockJsDependency.js'));
  });

  it('is possible to resolve node modules with custom extensions', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js', '.jsx'],
    } as ResolverConfig);
    const src = require.resolve('../');
    const resolvedJsx = await resolver.resolveModuleAsync(
      src,
      './__mocks__/mockJsxDependency',
    );
    expect(resolvedJsx).toBe(
      require.resolve('../__mocks__/mockJsxDependency.jsx'),
    );
  });

  it('is possible to resolve node modules with custom extensions and platforms', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js', '.jsx'],
      platforms: ['native'],
    } as ResolverConfig);
    const src = require.resolve('../');
    const resolvedJsx = await resolver.resolveModuleAsync(
      src,
      './__mocks__/mockJsxDependency',
    );
    expect(resolvedJsx).toBe(
      require.resolve('../__mocks__/mockJsxDependency.native.jsx'),
    );
  });

  it('is possible to resolve node modules by resolving their realpath', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const src = path.join(
      path.resolve(__dirname, '../../src/__mocks__/bar/node_modules/'),
      'foo/index.js',
    );
    const resolved = await resolver.resolveModuleAsync(src, 'dep');
    expect(resolved).toBe(
      require.resolve('../../src/__mocks__/foo/node_modules/dep/index.js'),
    );
  });

  it('is possible to specify custom resolve paths', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const src = require.resolve('../');
    const resolved = await resolver.resolveModuleAsync(
      src,
      'mockJsDependency',
      {
        paths: [
          path.resolve(__dirname, '../../src/__tests__'),
          path.resolve(__dirname, '../../src/__mocks__'),
        ],
      },
    );
    expect(resolved).toBe(require.resolve('../__mocks__/mockJsDependency.js'));
  });

  it('does not confuse directories with files', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const mocksDirectory = path.resolve(__dirname, '../__mocks__');
    const fooSlashFoo = path.join(mocksDirectory, 'foo/foo.js');
    const fooSlashIndex = path.join(mocksDirectory, 'foo/index.js');

    const resolvedWithSlash = await resolver.resolveModuleAsync(
      fooSlashFoo,
      './',
    );
    const resolvedWithDot = await resolver.resolveModuleAsync(fooSlashFoo, '.');
    expect(resolvedWithSlash).toBe(fooSlashIndex);
    expect(resolvedWithSlash).toBe(resolvedWithDot);
  });
});

describe('core module specifiers', () => {
  let resolver: Resolver;
  const src = require.resolve('../');

  beforeEach(() => {
    resolver = new Resolver(ModuleMap.create('/'), {
      extensions: ['.js'],
      hasCoreModules: true,
    } as ResolverConfig);
  });

  it.each(['fs', 'node:fs'])(
    'resolves %s to the incoming specifier, sync and async alike',
    async specifier => {
      expect(resolver.resolveModule(src, specifier)).toBe(specifier);
      await expect(resolver.resolveModuleAsync(src, specifier)).resolves.toBe(
        specifier,
      );
    },
  );

  // `node:test` has no bare counterpart, so stripping the prefix leaves a bare
  // specifier that resolves to nothing - or to a userland package by that name.
  it('keeps the prefix on a builtin that only exists prefixed', async () => {
    expect(resolver.resolveModule(src, 'node:test')).toBe('node:test');
    await expect(resolver.resolveModuleAsync(src, 'node:test')).resolves.toBe(
      'node:test',
    );
  });

  it.each(['fs', 'node:fs'])(
    'reports no stub module for %s without a moduleNameMapper entry',
    async specifier => {
      expect(resolver.resolveStubModuleName(src, specifier)).toBeNull();
      await expect(
        resolver.resolveStubModuleNameAsync(src, specifier),
      ).resolves.toBeNull();
    },
  );

  describe('moduleNameMapper', () => {
    const mappedModule = require.resolve('../__mocks__/mockJsDependency.js');

    function createMappingResolver(regex: RegExp) {
      return new Resolver(ModuleMap.create('/'), {
        extensions: ['.js'],
        hasCoreModules: true,
        moduleNameMapper: [{moduleName: './__mocks__/mockJsDependency', regex}],
      } as ResolverConfig);
    }

    async function expectMapped(
      mappingResolver: Resolver,
      specifier: string,
    ): Promise<void> {
      expect(mappingResolver.isCoreModule(specifier)).toBe(false);
      expect(mappingResolver.resolveModule(src, specifier)).toBe(mappedModule);
      await expect(
        mappingResolver.resolveModuleAsync(src, specifier),
      ).resolves.toBe(mappedModule);
    }

    async function expectCore(
      mappingResolver: Resolver,
      specifier: string,
    ): Promise<void> {
      expect(mappingResolver.isCoreModule(specifier)).toBe(true);
      expect(mappingResolver.resolveModule(src, specifier)).toBe(specifier);
      await expect(
        mappingResolver.resolveModuleAsync(src, specifier),
      ).resolves.toBe(specifier);
    }

    it('maps only the bare specifier when the pattern targets it', async () => {
      const mappingResolver = createMappingResolver(/^fs$/);

      await expectMapped(mappingResolver, 'fs');
      await expectCore(mappingResolver, 'node:fs');
    });

    it('maps only the prefixed specifier when the pattern targets it', async () => {
      const mappingResolver = createMappingResolver(/^node:fs$/);

      await expectMapped(mappingResolver, 'node:fs');
      await expectCore(mappingResolver, 'fs');
    });

    it('maps both spellings when the pattern makes the prefix optional', async () => {
      const mappingResolver = createMappingResolver(/^(node:)?fs$/);

      await expectMapped(mappingResolver, 'fs');
      await expectMapped(mappingResolver, 'node:fs');
    });

    it('does not map `node:test` from a pattern targeting bare `test`', async () => {
      await expectCore(createMappingResolver(/^test$/), 'node:test');
    });

    it('does not map a double prefixed specifier from a pattern targeting `node:fs`', async () => {
      const mappingResolver = createMappingResolver(/^node:fs$/);

      expect(
        mappingResolver.resolveStubModuleName(src, 'node:node:fs'),
      ).toBeNull();
      await expect(
        mappingResolver.resolveStubModuleNameAsync(src, 'node:node:fs'),
      ).resolves.toBeNull();
    });
  });
});

describe('getMockModule', () => {
  it('is possible to use custom resolver to resolve deps inside mock modules with moduleNameMapper', () => {
    mockUserResolver.mockImplementation(() => 'module');

    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
      moduleNameMapper: [
        {
          moduleName: '$1',
          regex: /(.*)/,
        },
      ],
      resolver: require.resolve('../__mocks__/userResolver'),
    } as ResolverConfig);
    const src = require.resolve('../');
    resolver.getMockModule(src, 'dependentModule');

    expect(mockUserResolver).toHaveBeenCalled();
    expect(mockUserResolver.mock.calls[0][0]).toBe('dependentModule');
    expect(mockUserResolver.mock.calls[0][1]).toHaveProperty(
      'basedir',
      path.dirname(src),
    );
  });

  it.each(['fs', 'node:fs'])(
    'finds the manual mock stored under the unprefixed name for %s',
    specifier => {
      const mockPath = path.join('/root', '__mocks__', 'fs.js');
      const moduleMap = ModuleMap.create('/');
      jest
        .spyOn(moduleMap, 'getMockModule')
        .mockImplementation(name => (name === 'fs' ? mockPath : undefined));
      const resolver = new Resolver(moduleMap, {
        extensions: ['.js'],
        hasCoreModules: true,
      } as ResolverConfig);

      expect(resolver.getMockModule(require.resolve('../'), specifier)).toBe(
        mockPath,
      );
    },
  );
});

describe('getMockModuleAsync', () => {
  it('is possible to use custom resolver to resolve deps inside mock modules with moduleNameMapper', async () => {
    mockUserResolverAsync.async.mockResolvedValue('module');

    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
      moduleNameMapper: [
        {
          moduleName: '$1',
          regex: /(.*)/,
        },
      ],
      resolver: require.resolve('../__mocks__/userResolverAsync'),
    } as ResolverConfig);
    const src = require.resolve('../');

    await resolver.resolveModuleAsync(src, 'dependentModule', {
      conditions: ['browser'],
    });

    expect(mockUserResolverAsync.async).toHaveBeenCalled();
    expect(mockUserResolverAsync.async.mock.calls[0][0]).toBe(
      'dependentModule',
    );
    expect(mockUserResolverAsync.async.mock.calls[0][1]).toHaveProperty(
      'basedir',
      path.dirname(src),
    );
    expect(mockUserResolverAsync.async.mock.calls[0][1]).toHaveProperty(
      'conditions',
      ['browser'],
    );
  });

  it.each(['fs', 'node:fs'])(
    'finds the manual mock stored under the unprefixed name for %s',
    async specifier => {
      const mockPath = path.join('/root', '__mocks__', 'fs.js');
      const moduleMap = ModuleMap.create('/');
      jest
        .spyOn(moduleMap, 'getMockModule')
        .mockImplementation(name => (name === 'fs' ? mockPath : undefined));
      const resolver = new Resolver(moduleMap, {
        extensions: ['.js'],
        hasCoreModules: true,
      } as ResolverConfig);

      await expect(
        resolver.getMockModuleAsync(require.resolve('../'), specifier, {}),
      ).resolves.toBe(mockPath);
    },
  );
});

describe('getModuleLookups', () => {
  const makeResolver = (options: Partial<ResolverConfig> = {}) =>
    new Resolver(ModuleMap.create('/'), {
      extensions: ['.js'],
      ...options,
    } as ResolverConfig);

  it('returns the same lookups for equal options', () => {
    const resolver = makeResolver();

    expect(resolver.getModuleLookups({conditions: ['require']})).toBe(
      resolver.getModuleLookups({conditions: ['require']}),
    );
    expect(resolver.getModuleLookups({conditions: ['require']})).not.toBe(
      resolver.getModuleLookups({conditions: ['import']}),
    );
  });

  it('keeps importers and names apart', () => {
    const {mocks, modules} = makeResolver().getModuleLookups({});
    modules.set('/a', 'foo', '/foo.js');
    mocks.set('/a', 'foo', null);

    expect(modules.get('/a', 'foo')).toBe('/foo.js');
    expect(modules.get('/a', 'bar')).toBeUndefined();
    expect(modules.get('/b', 'foo')).toBeUndefined();
    expect(mocks.get('/a', 'foo')).toBeNull();
  });

  it('does not share lookups between resolvers', () => {
    expect(makeResolver().getModuleLookups({})).not.toBe(
      makeResolver().getModuleLookups({}),
    );
  });

  it('starts over after the default resolver cache is cleared', () => {
    const resolver = makeResolver();
    const lookups = resolver.getModuleLookups({});

    Resolver.clearDefaultResolverCache();

    expect(resolver.getModuleLookups({})).not.toBe(lookups);
  });

  it('shares nothing that a custom resolver answers', () => {
    const resolver = makeResolver({
      resolver: require.resolve('../__mocks__/userResolver'),
    });

    expect(resolver.getModuleLookups({})).not.toBe(
      resolver.getModuleLookups({}),
    );
    expect(resolver.getModuleLookups({skipCustomResolver: true})).toBe(
      resolver.getModuleLookups({skipCustomResolver: true}),
    );
  });
});

describe('getModuleID', () => {
  let moduleMap: IModuleMap;

  beforeEach(() => {
    moduleMap = ModuleMap.create('/');
  });

  test('does not share cached IDs between virtual and normal mocks', () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const from = require.resolve('../');
    const moduleName = './__mocks__/mockJsDependency';
    const virtualMockPath = resolver.getModulePath(from, moduleName);

    const virtualID = resolver.getModuleID(
      new Map([[virtualMockPath, true]]),
      from,
      moduleName,
      {},
    );
    const normalID = resolver.getModuleID(new Map(), from, moduleName, {});

    expect(normalID).not.toBe(virtualID);
  });

  test('does not share async cached IDs between virtual and normal mocks', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const from = require.resolve('../');
    const moduleName = './__mocks__/mockJsDependency';
    const virtualMockPath = resolver.getModulePath(from, moduleName);

    const virtualID = await resolver.getModuleIDAsync(
      new Map([[virtualMockPath, true]]),
      from,
      moduleName,
      {},
    );
    const normalID = await resolver.getModuleIDAsync(
      new Map(),
      from,
      moduleName,
      {},
    );

    expect(normalID).not.toBe(virtualID);
  });

  test('sync and async produce the same ID for a data: URI', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const from = require.resolve('../');
    const moduleName = 'data:text/javascript,export default 42';

    const syncID = resolver.getModuleID(new Map(), from, moduleName, {});
    const asyncID = await resolver.getModuleIDAsync(
      new Map(),
      from,
      moduleName,
      {},
    );

    expect(asyncID).toBe(syncID);
  });

  test('does not apply moduleNameMapper to the ID of a file itself', async () => {
    const from = require.resolve('../');
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
      moduleNameMapper: [{moduleName: '$1', regex: /^(.*)$/}],
    } as ResolverConfig);
    const unmappedID = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig).getModuleID(new Map(), from, undefined, {});

    expect(resolver.getModuleID(new Map(), from, undefined, {})).toBe(
      unmappedID,
    );
    await expect(
      resolver.getModuleIDAsync(new Map(), from, undefined, {}),
    ).resolves.toBe(unmappedID);
  });

  test('async caches data: URI IDs', async () => {
    const resolver = new Resolver(moduleMap, {
      extensions: ['.js'],
    } as ResolverConfig);
    const from = require.resolve('../');
    const moduleName = 'data:text/javascript,export default 42';
    const getAbsolutePath = jest.spyOn(
      resolver as unknown as {_getAbsolutePathAsync: () => Promise<string>},
      '_getAbsolutePathAsync',
    );

    const firstID = await resolver.getModuleIDAsync(
      new Map(),
      from,
      moduleName,
      {},
    );
    const secondID = await resolver.getModuleIDAsync(
      new Map(),
      from,
      moduleName,
      {},
    );

    expect(secondID).toBe(firstID);
    expect(getAbsolutePath).toHaveBeenCalledTimes(1);
  });
});

describe('default resolver factory reuse', () => {
  const {ResolverFactory} = require('unrs-resolver') as {
    ResolverFactory: typeof import('unrs-resolver').ResolverFactory;
  };

  test('reuses one factory per options shape instead of cloning per call', () => {
    const cloneWithOptions = jest.spyOn(
      ResolverFactory.prototype,
      'cloneWithOptions',
    );

    const findOptions = {
      basedir: __dirname,
      conditions: ['require', 'node', 'default'],
      extensions: ['.js'],
      moduleDirectory: ['node_modules'],
    };
    Resolver.findNodeModule('jest-util', findOptions);
    Resolver.findNodeModule('jest-util', findOptions);
    Resolver.findNodeModule('jest-haste-map', findOptions);

    expect(cloneWithOptions).not.toHaveBeenCalled();

    Resolver.findNodeModule('jest-util', {
      ...findOptions,
      conditions: ['import', 'default'],
    });
    Resolver.findNodeModule('jest-util', {
      ...findOptions,
      conditions: ['import', 'default'],
    });

    expect(cloneWithOptions).toHaveBeenCalledTimes(1);
  });
});

describe('nodeModulesPaths', () => {
  it('provides custom module paths after node_modules', () => {
    const src = require.resolve('../');
    const result = nodeModulesPaths(src, {paths: ['./customFolder']});
    expect(result.at(-1)).toBe('./customFolder');
  });

  it('provides custom module multi paths after node_modules', () => {
    const src = require.resolve('../');
    const result = nodeModulesPaths(src, {
      paths: ['./customFolder', './customFolder2', './customFolder3'],
    });
    expect(result.slice(-3)).toStrictEqual([
      './customFolder',
      './customFolder2',
      './customFolder3',
    ]);
  });
});

describe('Resolver.getModulePaths() -> nodeModulesPaths()', () => {
  const _path = path;
  let moduleMap: IModuleMap;

  beforeEach(() => {
    jest.resetModules();

    moduleMap = ModuleMap.create('/');

    // Mocking realpath to function the old way, where it just looks at
    // pathstrings instead of actually trying to access the physical directory.
    // This test suite won't work otherwise, since we cannot make assumptions
    // about the test environment when it comes to absolute paths.
    jest.doMock('graceful-fs', () => ({
      ...jest.requireActual<typeof import('graceful-fs')>('graceful-fs'),
      realPathSync: {
        native: (dirInput: string) => dirInput,
      },
    }));
  });

  afterAll(() => {
    jest.resetModules();
    jest.dontMock('path');
  });

  it('can resolve node modules relative to absolute paths in "moduleDirectories" on Windows platforms', () => {
    jest.doMock('path', () => _path.win32);
    const path = require('path');
    const Resolver = require('../').default;

    const cwd = 'D:\\temp\\project';
    const src = 'C:\\path\\to\\node_modules';
    const resolver = new Resolver(moduleMap, {
      moduleDirectories: [src, 'node_modules'],
    });
    const dirs_expected = [
      src,
      `${cwd}\\node_modules`,
      `${path.dirname(cwd)}\\node_modules`,
      'D:\\node_modules',
    ];
    const dirs_actual = resolver.getModulePaths(cwd);
    expect(dirs_actual).toEqual(expect.arrayContaining(dirs_expected));
  });

  it('can resolve node modules relative to absolute paths in "moduleDirectories" on Posix platforms', () => {
    jest.doMock('path', () => _path.posix);
    const path = require('path');
    const Resolver = require('../').default;

    const cwd = '/temp/project';
    const src = '/path/to/node_modules';
    const resolver = new Resolver(moduleMap, {
      moduleDirectories: [src, 'node_modules'],
    });
    const dirs_expected = [
      src,
      `${cwd}/node_modules`,
      `${path.dirname(cwd)}/node_modules`,
      '/node_modules',
    ];
    const dirs_actual = resolver.getModulePaths(cwd);
    expect(dirs_actual).toEqual(expect.arrayContaining(dirs_expected));
  });
});

describe('Resolver.getGlobalPaths()', () => {
  const _path = path;
  let moduleMap: IModuleMap;
  beforeEach(() => {
    moduleMap = ModuleMap.create('/');
  });

  it('return global paths with npm package', () => {
    jest.doMock('path', () => _path.posix);
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const globalPaths = resolver.getGlobalPaths('jest');
    expect(globalPaths.length).toBeGreaterThan(0);
    for (const globalPath of globalPaths)
      expect(require.resolve.paths('jest')).toContain(globalPath);
  });

  it('return empty array with builtin module', () => {
    jest.doMock('path', () => _path.posix);
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const globalPaths = resolver.getGlobalPaths('fs');
    expect(globalPaths).toStrictEqual([]);
  });

  it('return global paths with absolute path', () => {
    jest.doMock('path', () => _path.posix);
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const globalPaths = resolver.getGlobalPaths('/');
    for (const globalPath of globalPaths)
      expect(require.resolve.paths('/')).toContain(globalPath);
  });

  it('return empty array with relative path', () => {
    jest.doMock('path', () => _path.posix);
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const globalPaths = resolver.getGlobalPaths('./');
    expect(globalPaths).toStrictEqual([]);
  });

  it('return empty array without module name', () => {
    jest.doMock('path', () => _path.posix);
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    const globalPaths = resolver.getGlobalPaths();
    expect(globalPaths).toStrictEqual([]);
  });
});

describe('canResolveSync', () => {
  // The other suites auto-mock `userResolver`/`userResolverAsync`, which
  // changes their shape; load the real modules here to test detection.
  beforeAll(() => {
    jest.unmock('../__mocks__/userResolver');
    jest.unmock('../__mocks__/userResolverAsync');
  });
  afterAll(() => {
    jest
      .mock('../__mocks__/userResolver')
      .mock('../__mocks__/userResolverAsync');
  });

  it('returns true when no user resolver is configured', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {} as ResolverConfig);
    expect(resolver.canResolveSync()).toBe(true);
  });

  it('returns true when the user resolver exports a plain function', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      resolver: require.resolve('../__mocks__/userResolver'),
    } as ResolverConfig);
    expect(resolver.canResolveSync()).toBe(true);
  });

  it('returns true when the user resolver exports a `sync` hook', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      resolver: require.resolve('../__mocks__/userResolverSync'),
    } as ResolverConfig);
    expect(resolver.canResolveSync()).toBe(true);
  });

  it('returns true when the user resolver exports both `sync` and `async`', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      resolver: require.resolve('../__mocks__/userResolverDual'),
    } as ResolverConfig);
    expect(resolver.canResolveSync()).toBe(true);
  });

  it('reports a distinct async hook only when one is exported', () => {
    const moduleMap = ModuleMap.create('/');
    const dual = new Resolver(moduleMap, {
      resolver: require.resolve('../__mocks__/userResolverDual'),
    } as ResolverConfig);
    expect(dual.hasDistinctAsyncResolver()).toBe(true);
    const plain = new Resolver(moduleMap, {
      resolver: require.resolve('../__mocks__/userResolver'),
    } as ResolverConfig);
    expect(plain.hasDistinctAsyncResolver()).toBe(false);
    const syncOnly = new Resolver(moduleMap, {
      resolver: require.resolve('../__mocks__/userResolverSync'),
    } as ResolverConfig);
    expect(syncOnly.hasDistinctAsyncResolver()).toBe(false);
    const none = new Resolver(moduleMap, {} as ResolverConfig);
    expect(none.hasDistinctAsyncResolver()).toBe(false);
    const asyncOnly = new Resolver(moduleMap, {
      resolver: require.resolve('../__mocks__/userResolverAsync'),
    } as ResolverConfig);
    expect(asyncOnly.hasDistinctAsyncResolver()).toBe(false);
  });

  it('returns false when the user resolver only exports `async`', () => {
    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      resolver: require.resolve('../__mocks__/userResolverAsync'),
    } as ResolverConfig);
    expect(resolver.canResolveSync()).toBe(false);
  });

  it('returns true when the user resolver is an ES module exporting a function as `default`', async () => {
    const resolverPath = require.resolve('../__mocks__/userResolverEsm');

    await preloadResolver(resolverPath);

    const moduleMap = ModuleMap.create('/');
    const resolver = new Resolver(moduleMap, {
      resolver: resolverPath,
    } as ResolverConfig);
    expect(resolver.canResolveSync()).toBe(true);
  });
});

describe('preserveSymlinks', () => {
  const ORIGINAL_NODE_PRESERVE_SYMLINKS = process.env.NODE_PRESERVE_SYMLINKS;
  const ORIGINAL_NODE_OPTIONS = process.env.NODE_OPTIONS;
  const ORIGINAL_EXEC_ARGV = process.execArgv;

  let appDir: string;
  let realModuleEntry: string;
  let symlinkedModuleEntry: string;
  let tempDir: string;

  beforeAll(() => {
    // `app/node_modules/dep` is a symlink to the real `packages/dep` module.
    // `realpathSync.native` avoids macOS `/var` -> `/private/var` discrepancies,
    // and expands short names such as `RUNNER~1` on Windows.
    tempDir = fs.realpathSync.native(
      fs.mkdtempSync(path.join(tmpdir(), 'jest-resolve-preserve-symlinks-')),
    );
    const realModuleDir = path.join(tempDir, 'packages', 'dep');
    appDir = path.join(tempDir, 'app');

    fs.mkdirSync(realModuleDir, {recursive: true});
    fs.mkdirSync(path.join(appDir, 'node_modules'), {recursive: true});
    fs.writeFileSync(
      path.join(realModuleDir, 'package.json'),
      JSON.stringify({main: 'index.js', name: 'dep', version: '1.0.0'}),
    );
    fs.writeFileSync(
      path.join(realModuleDir, 'index.js'),
      'module.exports = 1;\n',
    );

    const symlinkedModuleDir = path.join(appDir, 'node_modules', 'dep');
    // `junction` works on Windows without elevated privileges.
    fs.symlinkSync(realModuleDir, symlinkedModuleDir, 'junction');

    realModuleEntry = path.join(realModuleDir, 'index.js');
    symlinkedModuleEntry = path.join(symlinkedModuleDir, 'index.js');
  });

  afterAll(() => {
    fs.rmSync(tempDir, {force: true, recursive: true});
  });

  beforeEach(() => {
    delete process.env.NODE_PRESERVE_SYMLINKS;
    delete process.env.NODE_OPTIONS;
    process.execArgv = [];
  });

  afterEach(() => {
    if (ORIGINAL_NODE_PRESERVE_SYMLINKS === undefined) {
      delete process.env.NODE_PRESERVE_SYMLINKS;
    } else {
      process.env.NODE_PRESERVE_SYMLINKS = ORIGINAL_NODE_PRESERVE_SYMLINKS;
    }
    if (ORIGINAL_NODE_OPTIONS === undefined) {
      delete process.env.NODE_OPTIONS;
    } else {
      process.env.NODE_OPTIONS = ORIGINAL_NODE_OPTIONS;
    }
    process.execArgv = ORIGINAL_EXEC_ARGV;
  });

  const findDep = () => Resolver.findNodeModule('dep', {basedir: appDir});

  it('realpaths symlinked modules by default', () => {
    expect(findDep()).toBe(realModuleEntry);
  });

  it('preserves symlinks when NODE_PRESERVE_SYMLINKS=1', () => {
    process.env.NODE_PRESERVE_SYMLINKS = '1';
    expect(findDep()).toBe(symlinkedModuleEntry);
  });

  it('caches the detection until the resolver cache is cleared', () => {
    expect(findDep()).toBe(realModuleEntry);

    process.env.NODE_PRESERVE_SYMLINKS = '1';
    expect(findDep()).toBe(realModuleEntry);

    Resolver.clearDefaultResolverCache();
    expect(findDep()).toBe(symlinkedModuleEntry);
  });

  it.each([
    {execArgv: [], expectedEntry: () => realModuleEntry},
    {
      execArgv: ['--preserve-symlinks'],
      expectedEntry: () => symlinkedModuleEntry,
    },
  ])(
    'looks up module paths from the directory Node uses with $execArgv',
    ({execArgv, expectedEntry}) => {
      process.execArgv = execArgv;
      const resolver = new Resolver(ModuleMap.create('/'), {
        moduleDirectories: ['node_modules'],
      } as ResolverConfig);

      expect(
        resolver.getModulePaths(path.dirname(symlinkedModuleEntry))[0],
      ).toBe(path.join(path.dirname(expectedEntry()), 'node_modules'));
    },
  );
});

describe('getPossibleModulePaths', () => {
  const rootDir = path.resolve('/jest-possible-paths');
  const file = (...parts: Array<string>) => path.join(rootDir, ...parts);
  const from = file('src', 'from.js');

  const find = (moduleName: string, options: Partial<ResolverConfig> = {}) =>
    new Resolver(ModuleMap.create(rootDir), {
      extensions: ['.js'],
      hasCoreModules: true,
      moduleDirectories: ['lib'],
      rootDir,
      ...options,
    }).getPossibleModulePaths(from, moduleName);

  it('resolves relative and absolute names', () => {
    expect(find('./a')).toEqual([file('src', 'a')]);
    expect(find('../a/')).toEqual([file('a')]);
    expect(find(file('b'))).toEqual([file('b')]);
  });

  it('looks for bare names in module directories and module paths', () => {
    expect(find('pkg/a').slice(0, 2)).toEqual([
      file('src', 'lib', 'pkg', 'a'),
      file('lib', 'pkg', 'a'),
    ]);
    expect(find('a', {modulePaths: [file('shared')]}).at(-1)).toBe(
      file('shared', 'a'),
    );
  });

  it.each(['pkg', '@scope/pkg'])(
    'follows the link to the workspace package %s',
    name => {
      const root = fs.realpathSync.native(
        fs.mkdtempSync(path.join(tmpdir(), 'jest-possible-paths-')),
      );
      try {
        const target = path.join(root, 'packages', 'pkg');
        const link = path.join(root, 'node_modules', name);
        fs.mkdirSync(target, {recursive: true});
        fs.mkdirSync(path.dirname(link), {recursive: true});
        fs.symlinkSync(target, link, 'junction');
        const resolver = new Resolver(ModuleMap.create(root), {
          extensions: ['.js'],
          hasCoreModules: true,
          moduleDirectories: ['node_modules'],
          rootDir: root,
        });

        const testFile = path.join(root, 'a.test.js');
        expect(
          resolver.getPossibleModulePaths(testFile, `${name}/dir/a`)[0],
        ).toBe(path.join(target, 'dir', 'a'));
        expect(resolver.getPossibleModulePaths(testFile, name)[0]).toBe(target);
      } finally {
        fs.rmSync(root, {force: true, recursive: true});
      }
    },
  );

  it('skips module directories whose links cannot be followed', () => {
    const root = fs.realpathSync.native(
      fs.mkdtempSync(path.join(tmpdir(), 'jest-possible-paths-')),
    );
    try {
      fs.writeFileSync(path.join(root, 'file'), '');
      const circular = path.join(root, 'circular', 'pkg');
      fs.mkdirSync(path.dirname(circular));
      fs.symlinkSync(circular, circular, 'junction');
      const resolver = new Resolver(ModuleMap.create(root), {
        extensions: ['.js'],
        hasCoreModules: true,
        moduleDirectories: ['file', 'circular'],
        rootDir: root,
      });

      expect(
        resolver
          .getPossibleModulePaths(path.join(root, 'a.test.js'), 'pkg/a')
          .slice(0, 2),
      ).toEqual([
        path.join(root, 'file', 'pkg', 'a'),
        path.join(root, 'circular', 'pkg', 'a'),
      ]);
    } finally {
      fs.rmSync(root, {force: true, recursive: true});
    }
  });

  describe('with moduleNameMapper', () => {
    const moduleNameMapper = [
      {moduleName: file('mapped', '$1'), regex: /^@\/(.*)$/},
      {moduleName: [file('one'), file('two')], regex: /^\.\/both$/},
    ];

    it('uses the mapped paths', () => {
      expect(find('@/a', {moduleNameMapper})).toEqual([file('mapped', 'a')]);
      expect(find('./both', {moduleNameMapper})).toEqual([
        file('one'),
        file('two'),
      ]);
    });

    it('uses the name itself if no mapping matches', () => {
      expect(find('./a', {moduleNameMapper})).toEqual([file('src', 'a')]);
    });
  });
});
