/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

'use strict';

const moduleNameMapper = {
  '\\.css$': '<rootDir>/__mocks__/ManuallyMocked',
  '^[./a-zA-Z0-9$_-]+.png$': 'RelativeImageStub',
  '^image![a-zA-Z0-9$_-]+$': 'global_image_stub',
  mappedToDirectory: '<rootDir>/MyDirectoryModule',
  mappedToModule: '<rootDir>/TestModuleNameMapperResolution',
  mappedToPath: '<rootDir>/global_image_stub.js',
  'module/name/(.*)': '<rootDir>/mapped_module_$1.js',
};

let createRuntime;

beforeEach(() => {
  createRuntime = require('createRuntime');
});

it('mocks modules by default when using automocking', async () => {
  const runtime = await createRuntime(__filename, {
    automock: true,
    moduleNameMapper,
  });
  const exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'RegularModule',
  );
  expect(exports.setModuleStateValue._isMockFunction).toBe(true);
});

it('automocks with a moduleNameMapper pattern that matches an empty name', async () => {
  const runtime = await createRuntime(__filename, {
    automock: true,
    moduleNameMapper: {'^(.*)$': '$1'},
  });
  const exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    './RegularModule',
  );
  expect(exports.setModuleStateValue._isMockFunction).toBe(true);
});

it('maps a core module specifier through moduleNameMapper', async () => {
  const runtime = await createRuntime(__filename, {
    moduleNameMapper: {...moduleNameMapper, '^fs$': '<rootDir>/RegularModule'},
  });
  const exports = runtime.requireModule(runtime.__mockRootPath, 'fs');
  expect(exports.isRealModule).toBe(true);
});

it("doesn't mock modules when explicitly unmocked when using automocking", async () => {
  const runtime = await createRuntime(__filename, {
    automock: true,
    moduleNameMapper,
  });
  const root = runtime.requireModule(runtime.__mockRootPath);
  root.jest.unmock('RegularModule');
  const exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'RegularModule',
  );
  expect(exports.isRealModule).toBe(true);
});

it("doesn't mock modules when explicitly unmocked via a different name", async () => {
  const runtime = await createRuntime(__filename, {
    automock: true,
    moduleNameMapper,
  });
  const root = runtime.requireModule(runtime.__mockRootPath);
  root.jest.unmock('./RegularModule');
  const exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'RegularModule',
  );
  expect(exports.isRealModule).toBe(true);
});

it("doesn't mock modules when disableAutomock() has been called", async () => {
  const runtime = await createRuntime(__filename, {moduleNameMapper});
  const root = runtime.requireModule(runtime.__mockRootPath);
  root.jest.disableAutomock();
  const exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'RegularModule',
  );
  expect(exports.isRealModule).toBe(true);
});

it('uses manual mock when automocking on and mock is available', async () => {
  const runtime = await createRuntime(__filename, {
    automock: true,
    moduleNameMapper,
  });
  const exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'ManuallyMocked',
  );
  expect(exports.isManualMockModule).toBe(true);
});

it('does not use manual mock when automocking is off and a real module is available', async () => {
  const runtime = await createRuntime(__filename, {moduleNameMapper});
  const root = runtime.requireModule(runtime.__mockRootPath);
  root.jest.disableAutomock();
  const exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'ManuallyMocked',
  );
  expect(exports.isManualMockModule).toBe(false);
});

it('resolves mapped module names and unmocks them by default', async () => {
  const runtime = await createRuntime(__filename, {
    moduleFileExtensions: ['js', 'jsx'],
    moduleNameMapper,
  });
  let exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'image!not_really_a_module',
  );
  expect(exports.isGlobalImageStub).toBe(true);
  exports = runtime.requireModuleOrMock(runtime.__mockRootPath, 'mappedToPath');
  expect(exports.isGlobalImageStub).toBe(true);

  exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'mappedToModule',
  );
  expect(exports.moduleNameMapperResolutionWorks).toBe(true);

  exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'mappedToDirectory',
  );
  expect(exports.isIndex).toBe(true);

  exports = runtime.requireModuleOrMock(runtime.__mockRootPath, 'cat.png');
  expect(exports.isRelativeImageStub).toBe(true);

  exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    '../photos/dog.png',
  );
  expect(exports.isRelativeImageStub).toBe(true);

  exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'module/name/test',
  );
  expect(exports).toBe('mapped_module');

  exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'subdir1/style.css',
  );
  expect(exports.isManualMockModule).toBe(true);
});

it('automocking is disabled by default', async () => {
  const runtime = await createRuntime(__filename, {
    moduleNameMapper,
  });
  const exports = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'RegularModule',
  );
  expect(exports.setModuleStateValue._isMockFunction).toBeUndefined();
});

it('unmocks modules in config.unmockedModulePathPatterns for tests with automock enabled when automock is false', async () => {
  const runtime = await createRuntime(__filename, {
    automock: false,
    moduleNameMapper,
    unmockedModulePathPatterns: ['npm3-main-dep'],
  });
  const root = runtime.requireModule(runtime.__mockRootPath);
  root.jest.enableAutomock();
  const nodeModule = runtime.requireModuleOrMock(
    runtime.__mockRootPath,
    'npm3-main-dep',
  );
  const moduleData = nodeModule();
  expect(moduleData.isUnmocked()).toBe(true);
});

it('mock dispatch computes moduleID once per requireModuleOrMock call', async () => {
  // Use an explicit factory mock so the only `getCjsModuleId` calls come from
  // the dispatch path itself (no automock load that would call it again
  // through the cjsLoader recursion).
  const runtime = await createRuntime(__filename);
  const root = runtime.requireModule(runtime.__mockRootPath);
  root.jest.mock('my-virtual-module', () => ({foo: 'bar'}), {virtual: true});

  const shouldMockSpy = jest.spyOn(runtime.mockState, 'shouldMockCjs');
  const getModuleIdSpy = jest.spyOn(runtime._resolution, 'getCjsModuleId');

  runtime.requireModuleOrMock(runtime.__mockRootPath, 'my-virtual-module');

  // The point of `shouldMockCjs` returning `{shouldMock, moduleID}` is that
  // the caller threads the moduleID through to `_requireMockWithId` without
  // re-asking MockState. So one dispatch = one call to `shouldMockCjs`, and
  // exactly one underlying `getCjsModuleId` (the explicit-mock branch returns
  // before `decideSync` would compute `currentModuleID`).
  expect(shouldMockSpy).toHaveBeenCalledTimes(1);
  expect(getModuleIdSpy).toHaveBeenCalledTimes(1);

  shouldMockSpy.mockRestore();
  getModuleIdSpy.mockRestore();
});

describe.each(['expect', '@jest/expect'])(
  'framework singleton module: %s',
  moduleName => {
    it('requireModuleOrMock returns the internal instance', async () => {
      const runtime = await createRuntime(__filename);
      const internal = runtime.requireInternalModule(
        runtime.__mockRootPath,
        moduleName,
      );
      const user = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        moduleName,
      );
      expect(user).toBe(internal);
    });

    it('requireActual returns the internal instance', async () => {
      const runtime = await createRuntime(__filename);
      const internal = runtime.requireInternalModule(
        runtime.__mockRootPath,
        moduleName,
      );
      const actual = runtime.requireActual(runtime.__mockRootPath, moduleName);
      expect(actual).toBe(internal);
    });

    it('jest.mock() is respected and does not affect the global expect', async () => {
      const runtime = await createRuntime(__filename);
      const root = runtime.requireModule(runtime.__mockRootPath);
      const mockImpl = {isMock: true};
      root.jest.mock(moduleName, () => mockImpl);

      const mocked = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        moduleName,
      );
      expect(mocked).toBe(mockImpl);

      // The internal instance backing the global must be unaffected.
      const internal = runtime.requireInternalModule(
        runtime.__mockRootPath,
        moduleName,
      );
      expect(internal).not.toBe(mockImpl);

      // requireActual always bypasses the mock and returns the shared instance.
      const actual = runtime.requireActual(runtime.__mockRootPath, moduleName);
      expect(actual).toBe(internal);
    });
  },
);

it('unmocks virtual mocks after they have been mocked previously', async () => {
  const runtime = await createRuntime(__filename);
  const root = runtime.requireModule(runtime.__mockRootPath);

  const mockImpl = {foo: 'bar'};
  root.jest.mock('my-virtual-module', () => mockImpl, {virtual: true});

  expect(
    runtime.requireModuleOrMock(runtime.__mockRootPath, 'my-virtual-module'),
  ).toEqual(mockImpl);

  root.jest.unmock('my-virtual-module');

  expect(() => {
    runtime.requireModuleOrMock(runtime.__mockRootPath, 'my-virtual-module');
  }).toThrow(
    new Error("Cannot find module 'my-virtual-module' from 'root.js'"),
  );
});

describe('resetModules', () => {
  it('resets all the modules', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    let exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    expect(exports.getState()).toBe(1);
    exports.increment();
    expect(exports.getState()).toBe(2);
    runtime.resetModules();
    exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    expect(exports.getState()).toBe(1);
  });
});

describe('isolateModules', () => {
  it('keeps its registry isolated from global one', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    let exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    exports.increment();
    expect(exports.getState()).toBe(2);

    runtime.isolateModules(() => {
      exports = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'ModuleWithState',
      );
      expect(exports.getState()).toBe(1);
    });

    exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    expect(exports.getState()).toBe(2);
  });

  it('resets all modules after the block', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    let exports;
    runtime.isolateModules(() => {
      exports = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'ModuleWithState',
      );
      expect(exports.getState()).toBe(1);
      exports.increment();
      expect(exports.getState()).toBe(2);
    });

    exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    expect(exports.getState()).toBe(1);
  });

  it('resets module after failing', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    expect(() =>
      runtime.isolateModules(() => {
        throw new Error('Error from isolated module');
      }),
    ).toThrow('Error from isolated module');

    runtime.isolateModules(() => {
      expect(true).toBe(true);
    });
  });

  it('throws if the callback returns a Promise', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    expect(() => runtime.isolateModules(async () => {})).toThrow(
      'Returning a Promise from the callback of "isolateModules" is not supported. Use "await jest.isolateModulesAsync()" instead.',
    );

    // The isolation has ended, so another block can start.
    expect(() => runtime.isolateModules(() => {})).not.toThrow();
  });

  it('does not leave the Promise of the callback unhandled', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    const promise = Promise.reject(new Error('Error from isolated module'));
    const onRejected = jest.spyOn(promise, 'then');
    expect(() => runtime.isolateModules(() => promise)).toThrow(
      'Returning a Promise from the callback of "isolateModules"',
    );
    expect(onRejected).toHaveBeenCalled();
  });

  it('allows the callback to return a value', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    expect(() =>
      runtime.isolateModules(() =>
        runtime.requireModuleOrMock(runtime.__mockRootPath, 'ModuleWithState'),
      ),
    ).not.toThrow();
  });

  it('cannot nest isolateModules blocks', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    expect(() => {
      runtime.isolateModules(() => {
        runtime.isolateModules(() => {});
      });
    }).toThrow(
      'isolateModules cannot be nested inside another isolateModules or isolateModulesAsync.',
    );
  });

  it('can call resetModules within a isolateModules block', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    let exports;
    runtime.isolateModules(() => {
      exports = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'ModuleWithState',
      );
      expect(exports.getState()).toBe(1);

      exports.increment();
      runtime.resetModules();

      exports = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'ModuleWithState',
      );
      expect(exports.getState()).toBe(1);
    });

    exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    expect(exports.getState()).toBe(1);
  });

  it('reuses a node module manual mock loaded outside the block', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    const outer = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'mocked-node-module',
    );
    expect(outer.isManualMockModule).toBe(true);

    let inner;
    runtime.isolateModules(() => {
      inner = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'mocked-node-module',
      );
    });
    expect(inner).toBe(outer);
  });

  it('drops a node module manual mock first loaded inside the block', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    let inner;
    runtime.isolateModules(() => {
      inner = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'mocked-node-module',
      );
    });
    expect(inner.isManualMockModule).toBe(true);

    const outer = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'mocked-node-module',
    );
    expect(outer.isManualMockModule).toBe(true);
    expect(outer).not.toBe(inner);
  });

  describe('can use isolateModules from a beforeEach block', () => {
    let exports;
    beforeEach(() => {
      // Drop whatever earlier tests loaded into the outer registry, so the
      // state below is the same no matter which tests ran before this one.
      jest.resetModules();
      jest.isolateModules(() => {
        exports = require('./test_root/ModuleWithState');
      });
    });

    it('can use the required module from beforeEach and re-require it', () => {
      expect(exports.getState()).toBe(1);
      exports.increment();
      expect(exports.getState()).toBe(2);

      exports = require('./test_root/ModuleWithState');
      expect(exports.getState()).toBe(1);
      exports.increment();
      expect(exports.getState()).toBe(2);
    });
  });
});

describe('isolateModulesAsync', () => {
  it('keeps its registry isolated from global one', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    let exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    exports.increment();
    expect(exports.getState()).toBe(2);

    await runtime.isolateModulesAsync(async () => {
      exports = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'ModuleWithState',
      );
      expect(exports.getState()).toBe(1);
    });

    exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    expect(exports.getState()).toBe(2);
  });

  it('resets all modules after the block', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    let exports;
    await runtime.isolateModulesAsync(async () => {
      exports = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'ModuleWithState',
      );
      expect(exports.getState()).toBe(1);
      exports.increment();
      expect(exports.getState()).toBe(2);
    });

    exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    expect(exports.getState()).toBe(1);
  });

  it('resets module after failing', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    await expect(
      runtime.isolateModulesAsync(async () => {
        throw new Error('Error from isolated module');
      }),
    ).rejects.toThrow('Error from isolated module');

    await runtime.isolateModulesAsync(async () => {
      expect(true).toBe(true);
    });
  });

  it('cannot nest isolateModulesAsync blocks', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    await expect(async () => {
      await runtime.isolateModulesAsync(async () => {
        await runtime.isolateModulesAsync(() => Promise.resolve());
      });
    }).rejects.toThrow(
      'isolateModulesAsync cannot be nested inside another isolateModulesAsync or isolateModules.',
    );
  });

  it('can call resetModules within a isolateModules block', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    let exports;
    await runtime.isolateModulesAsync(async () => {
      exports = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'ModuleWithState',
      );
      expect(exports.getState()).toBe(1);

      exports.increment();
      runtime.resetModules();

      exports = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'ModuleWithState',
      );
      expect(exports.getState()).toBe(1);
    });

    exports = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'ModuleWithState',
    );
    expect(exports.getState()).toBe(1);
  });

  it('reuses a node module manual mock loaded outside the block', async () => {
    const runtime = await createRuntime(__filename, {
      moduleNameMapper,
    });
    const outer = runtime.requireModuleOrMock(
      runtime.__mockRootPath,
      'mocked-node-module',
    );
    expect(outer.isManualMockModule).toBe(true);

    let inner;
    await runtime.isolateModulesAsync(async () => {
      inner = runtime.requireModuleOrMock(
        runtime.__mockRootPath,
        'mocked-node-module',
      );
    });
    expect(inner).toBe(outer);
  });

  describe('can use isolateModulesAsync from a beforeEach block', () => {
    let exports;
    beforeEach(async () => {
      // Drop whatever earlier tests loaded into the outer registry, so the
      // state below is the same no matter which tests ran before this one.
      jest.resetModules();
      await jest.isolateModulesAsync(async () => {
        exports = require('./test_root/ModuleWithState');
      });
    });

    it('can use the required module from beforeEach and re-require it', () => {
      expect(exports.getState()).toBe(1);
      exports.increment();
      expect(exports.getState()).toBe(2);

      exports = require('./test_root/ModuleWithState');
      expect(exports.getState()).toBe(1);
      exports.increment();
      expect(exports.getState()).toBe(2);
    });
  });
});

describe('mocking names that `moduleNameMapper` sends to one file', () => {
  const mapper = {
    '/RegularModule(\\.js)?$': '<rootDir>/RegularModule',
    '/assets/': '<rootDir>/global_image_stub.js',
    '/global_image_stub$': '<rootDir>/global_image_stub.js',
    '\\.gif$': '<rootDir>/RegularModule.js',
    '\\.svg$': '<rootDir>/global_image_stub.js',
    '^@first/module$': '<rootDir>/RegularModule.js',
    '^@second/module$': '<rootDir>/RegularModule.js',
  };

  let warn;
  let runtime;
  let load;
  let jestObject;

  beforeEach(async () => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    runtime = await createRuntime(__filename, {moduleNameMapper: mapper});
    // Watchman can print a warning while the haste map is built.
    warn.mockClear();
    load = name => runtime.requireModuleOrMock(runtime.__mockRootPath, name);
    jestObject = runtime.requireModule(runtime.__mockRootPath).jest;
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it('keeps mocks of different relative paths apart', () => {
    const stub = load('./three.svg');
    jestObject.doMock('./one.svg', () => 'one');
    jestObject.doMock('./two.svg', () => 'two');

    expect(load('./one.svg')).toBe('one');
    expect(load('./two.svg')).toBe('two');
    expect(load('./three.svg')).toBe(stub);
    expect(warn).not.toHaveBeenCalled();
  });

  it('applies a mock of the mapped file to every path', () => {
    jestObject.doMock('./global_image_stub.js', () => 'every image');

    expect(load('./one.svg')).toBe('every image');
    expect(load('@/two.svg')).toBe('every image');
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps automocks of different relative paths apart', () => {
    jestObject.doMock('./one.gif');
    jestObject.doMock('./two.gif');

    const one = load('./one.gif');
    const two = load('./two.gif');
    expect(one.setModuleStateValue._isMockFunction).toBe(true);
    expect(one.setModuleStateValue).not.toBe(two.setModuleStateValue);
    expect(load('./three.gif').isRealModule).toBe(true);
    expect(
      load('./three.gif').setModuleStateValue._isMockFunction,
    ).toBeUndefined();
  });

  it('keeps a path with an extension apart from the same path without it', () => {
    jestObject.doMock('./nested/RegularModule.js', () => 'mocked');

    expect(load('./nested/RegularModule.js')).toBe('mocked');
    expect(load('./nested/RegularModule').isRealModule).toBe(true);
  });

  it('unmocks the dependencies of the mapped file with `deepUnmock`', async () => {
    runtime = await createRuntime(__filename, {
      automock: true,
      moduleNameMapper: {'\\.svg$': '<rootDir>/internal-root.js'},
    });
    load('@jest/globals').jest.deepUnmock('./one.svg');

    expect(load('./one.svg')()).toBe('internal-module-data');
  });

  it('applies a mock of a mapped file whose target has no extension', () => {
    jestObject.doMock('./RegularModule.js', () => 'mocked');

    expect(load('./RegularModule')).toBe('mocked');
    expect(load('./nested/RegularModule.js')).toBe('mocked');
  });

  it('applies a mock of the mapped file requested without its extension', () => {
    jestObject.doMock('./global_image_stub', () => 'every image');

    expect(load('./one.svg')).toBe('every image');
    expect(load('./nested/global_image_stub')).toBe('every image');
  });

  it.each([
    ['TestModuleNameMapperResolution.jsx', './TestModuleNameMapperResolution'],
    ['MyDirectoryModule/index.js', './MyDirectoryModule'],
    ['MyDirectoryModule/index.js', './MyDirectoryModule/'],
    ['MyDirectoryModule/index.js', './MyDirectoryModule/index'],
    ['MyDirectoryModule', './MyDirectoryModule/'],
    ['MyDirectoryModule', './MyDirectoryModule/index'],
    ['MyDirectoryModule', './MyDirectoryModule/index.js'],
  ])(
    'applies a mock of the mapped file %s requested as %s',
    async (target, mockedName) => {
      runtime = await createRuntime(__filename, {
        moduleNameMapper: {'^\\.': `<rootDir>/${target}`},
      });
      load('@jest/globals').jest.doMock(mockedName, () => 'mocked');

      expect(load('./other')).toBe('mocked');
    },
  );

  it('keeps the mock of a path when an alias or the mapped file is unmocked', () => {
    jestObject.doMock('./one.svg', () => 'one');
    jestObject.dontMock('@/one.svg');
    jestObject.dontMock('./global_image_stub.js');

    expect(load('./one.svg')).toBe('one');
  });

  it('applies a mock of the mapped file to paths unmocked before it', () => {
    jestObject.doMock('./two.svg', () => 'two');
    jestObject.dontMock('./one.svg');
    jestObject.doMock('./global_image_stub.js', () => 'every image');

    expect(load('./one.svg')).toBe('every image');
    expect(load('./two.svg')).toBe('two');
  });

  it('restores the mapped file after a relative path is unmocked', () => {
    const stub = load('./one.svg');
    jestObject.doMock('./one.svg', () => 'one');
    jestObject.dontMock('./one.svg');

    expect(load('./one.svg')).toBe(stub);
  });

  it('shares a mock between aliases with their own entries', () => {
    jestObject.doMock('@first/module', () => 'mocked');

    expect(load('@second/module')).toBe('mocked');
    expect(load('./RegularModule.js')).toBe('mocked');
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once when a mock also applies to another name of its entry', () => {
    jestObject.doMock('@/one.svg', () => 'one');
    load('@/one.svg');
    load('./one.svg');
    expect(warn).not.toHaveBeenCalled();

    load('@/two.svg');
    load('@/three.svg');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        "The mock of '@/one.svg' also applies to '@/two.svg'",
      ),
    );
  });

  it('warns once when a path mock misses an alias with the same file name', () => {
    const stub = load('@/one.svg');
    jestObject.doMock('./one.svg', () => 'one');
    load('./one.svg');
    load('./nested/one.svg');
    load('@/two.svg');
    expect(warn).not.toHaveBeenCalled();

    expect(load('@/one.svg')).toBe(stub);
    load('@/one.svg');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        "'@/one.svg' does not use the mocks of these paths",
      ),
    );
  });

  it('lists every mocked path that has the file name of the alias', () => {
    jestObject.doMock('./a/icon.svg', () => 'a');
    jestObject.doMock('./b/icon.svg', () => 'b');
    load('@/b/icon.svg');
    load('@/b/icon.svg');

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("  - './a/icon.svg'\n  - './b/icon.svg'\n"),
    );
  });

  it('warns when the missed alias has its own entry for the same file', () => {
    jestObject.doMock('./one.svg', () => 'one');
    load('@/assets/one.svg');

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(
        "'@/assets/one.svg' does not use the mocks of these paths",
      ),
    );
  });

  it('does not warn when the alias has its own mock or is unmocked', () => {
    jestObject.doMock('./one.svg', () => 'one');
    jestObject.doMock('@/one.svg', () => 'alias');
    expect(load('@/one.svg')).toBe('alias');

    jestObject.dontMock('@/one.svg');
    load('@/one.svg');
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns when a second mock replaces the first', () => {
    jestObject.doMock('@/one.svg', () => 'one');
    jestObject.doMock('@/two.svg', () => 'two');

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not warn about virtual mocks', () => {
    jestObject.doMock('@/one.svg', () => 'one', {virtual: true});
    jestObject.doMock('@/two.svg', () => 'two', {virtual: true});

    expect(load('@/one.svg')).toBe('one');
    expect(load('@/two.svg')).toBe('two');
    expect(warn).not.toHaveBeenCalled();
  });
});
