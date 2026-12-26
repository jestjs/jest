/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

'use strict';

import {builtinModules, createRequire} from 'module';
import * as path from 'path';
import {pathToFileURL} from 'url';
import {testWithSyncEsm} from '@jest/test-utils';
import slash from 'slash';

let createRuntime;

describe('Runtime requireModule', () => {
  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  it('finds haste modules', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'RegularModule',
    );
    expect(exports.isRealModule).toBe(true);
  });

  it('provides `module` to modules', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'RegularModule',
    );
    expect(Object.keys(exports.module)).toEqual([
      'children',
      'exports',
      'filename',
      'id',
      'isPreloading',
      'loaded',
      'path',
      'parent',
      'paths',
      'main',
    ]);
  });

  it('provides `module.parent` to modules', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'RequireRegularModule',
    );
    expect(Object.keys(exports.parent)).toEqual([
      'children',
      'exports',
      'filename',
      'id',
      'isPreloading',
      'loaded',
      'path',
      'parent',
      'paths',
      'main',
    ]);
  });

  it('`module.parent` should be undefined for entrypoints', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'RegularModule',
    );
    expect(exports.parent).toBeNull();
  });

  it('keeps `module.parent` after the module registry is reset', async () => {
    const runtime = await createRuntime(__filename);
    const parentModule = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenParentModule',
    );
    runtime.resetModules();
    expect(parentModule.children[0].parent).toBe(parentModule);
  });

  it('resolve module.parent.require correctly', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'inner_parent_module',
    );
    expect(exports.outputString).toBe('This should happen');
  });

  it('resolve module.parent.filename correctly', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'inner_parent_module',
    );

    expect(slash(exports.parentFileName.replace(__dirname, ''))).toBe(
      '/test_root/inner_parent_module.js',
    );
  });

  it('provides `module.loaded` to modules', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'RegularModule',
    );

    // `exports.loaded` is set while the module is loaded, so should be `false`
    expect(exports.loaded).toBe(false);
    // After the module is loaded we can query `module.loaded` again, at which point it should be `true`
    expect(exports.isLoaded()).toBe(true);
  });

  it('provides `module.filename` to modules', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'RegularModule',
    );
    expect(
      exports.filename.endsWith(`test_root${path.sep}RegularModule.js`),
    ).toBe(true);
  });

  it('provides `module.paths` to modules', async () => {
    const altModuleDir = 'bower_components';
    const moduleDirectories = ['node_modules', altModuleDir];

    const runtime = await createRuntime(__filename, {moduleDirectories});
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'RegularModule',
    );
    expect(exports.paths.length).toBeGreaterThan(0);
    const root = path.parse(process.cwd()).root;
    const globalPath = path.join(root, 'node_modules');
    const rootIndex = exports.paths.indexOf(globalPath);
    for (const [index, path] of exports.paths.entries()) {
      if (index <= rootIndex) {
        expect(moduleDirectories.some(dir => path.endsWith(dir))).toBe(true);
      }
    }
  });

  it('provides `require.main` to modules', async () => {
    const runtime = await createRuntime(__filename);
    runtime.testMainModule.current = module;
    for (const modulePath of [
      './test_root/modules_with_main/export_main.js',
      './test_root/modules_with_main/re_export_main.js',
    ]) {
      const mainModule = runtime.requireModule(__filename, modulePath);
      expect(mainModule).toBe(module);
    }
  });

  it('reflects a main module assigned after `require` was built', async () => {
    const runtime = await createRuntime(__filename);
    const lazy = runtime.requireModule(
      __filename,
      './test_root/modules_with_main/lazy_main.js',
    );
    expect(lazy.getMain()).toBeNull();
    runtime.testMainModule.current = module;
    expect(lazy.getMain()).toBe(module);
  });

  it('throws on non-existent haste modules', async () => {
    const runtime = await createRuntime(__filename);
    expect(() => {
      runtime.requireModule(runtime.__mockRootPath, 'DoesntExist');
    }).toThrow(new Error("Cannot find module 'DoesntExist' from 'root.js'"));
  });

  it('finds relative-path modules without file extension', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      './RegularModule',
    );
    expect(exports.isRealModule).toBe(true);
  });

  it('finds relative-path modules with file extension', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      './RegularModule.js',
    );
    expect(exports.isRealModule).toBe(true);
  });

  it('throws on non-existent relative-path modules', async () => {
    const runtime = await createRuntime(__filename);
    expect(() => {
      runtime.requireModule(runtime.__mockRootPath, './DoesntExist');
    }).toThrow(new Error("Cannot find module './DoesntExist' from 'root.js'"));
  });

  it('finds node core built-in modules', async () => {
    const runtime = await createRuntime(__filename);
    expect(() => {
      runtime.requireModule(runtime.__mockRootPath, 'fs');
    }).not.toThrow();
  });

  it('finds node core built-in modules with node:prefix', async () => {
    const runtime = await createRuntime(__filename);

    expect(runtime.requireModule(runtime.__mockRootPath, 'fs')).toBe(
      runtime.requireModule(runtime.__mockRootPath, 'node:fs'),
    );
    expect(runtime.requireModule(runtime.__mockRootPath, 'module')).toBe(
      runtime.requireModule(runtime.__mockRootPath, 'node:module'),
    );
  });

  it('finds and loads JSON files without file extension', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(runtime.__mockRootPath, './JSONFile');
    expect(exports.isJSONModule).toBe(true);
  });

  it('finds and loads JSON files with file extension', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      './JSONFile.json',
    );
    expect(exports.isJSONModule).toBe(true);
  });

  it('requires a JSON file twice successfully', async () => {
    const runtime = await createRuntime(__filename);
    const exports1 = runtime.requireModule(
      runtime.__mockRootPath,
      './JSONFile.json',
    );
    const exports2 = runtime.requireModule(
      runtime.__mockRootPath,
      './JSONFile.json',
    );
    expect(exports1.isJSONModule).toBe(true);
    expect(exports2.isJSONModule).toBe(true);
    expect(exports1).toBe(exports2);
  });

  it("provides manual mock when real module doesn't exist", async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'ExclusivelyManualMock',
    );
    expect(exports.isExclusivelyManualMockModule).toBe(true);
  });

  it("doesn't override real modules with manual mocks when explicitly unmocked", async () => {
    const runtime = await createRuntime(__filename, {
      automock: true,
    });
    const root = runtime.requireModule(runtime.__mockRootPath, './root.js');
    root.jest.resetModules();
    root.jest.unmock('ManuallyMocked');
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      'ManuallyMocked',
    );
    expect(exports.isManualMockModule).toBe(false);
  });

  it('resolves haste packages properly', async () => {
    const runtime = await createRuntime(__filename);
    const hastePackage = runtime.requireModule(
      runtime.__mockRootPath,
      'haste-package/core/module',
    );
    expect(hastePackage.isHastePackage).toBe(true);
  });

  it('resolves platform extensions based on the default platform', async () => {
    await createRuntime(__filename).then(runtime => {
      const exports = runtime.requireModule(runtime.__mockRootPath, 'Platform');

      expect(exports.platform).toBe('default');
    });
    await createRuntime(__filename, {
      haste: {
        defaultPlatform: 'ios',
        platforms: ['ios', 'android'],
      },
    }).then(runtime => {
      const exports = runtime.requireModule(runtime.__mockRootPath, 'Platform');

      expect(exports.platform).toBe('ios');
    });
    await createRuntime(__filename, {
      haste: {
        platforms: ['ios', 'android'],
      },
    }).then(runtime => {
      const exports = runtime.requireModule(runtime.__mockRootPath, 'Platform');

      expect(exports.platform).toBe('default');
    });
    await createRuntime(__filename, {
      haste: {
        defaultPlatform: 'android',
        platforms: ['ios', 'android'],
      },
    }).then(runtime => {
      const exports = runtime.requireModule(runtime.__mockRootPath, 'Platform');

      expect(exports.platform).toBe('android');
    });
    await createRuntime(__filename, {
      haste: {
        defaultPlatform: 'windows',
        platforms: ['ios', 'android', 'native', 'windows'],
      },
    }).then(runtime => {
      const exports = runtime.requireModule(runtime.__mockRootPath, 'Platform');

      // We prefer `native` over the default module if the default one
      // cannot be found.
      expect(exports.platform).toBe('native');
    });
  });

  it('finds modules encoded in UTF-8 *with BOM*', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      './utf8_with_bom.js',
    );
    expect(exports).toBe('isModuleEncodedInUTF8WithBOM');
  });

  it('finds and loads JSON files encoded in UTF-8 *with BOM*', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(
      runtime.__mockRootPath,
      './utf8_with_bom.json',
    );
    expect(exports.isJSONModuleEncodedInUTF8WithBOM).toBe(true);
  });

  it('should export a constructable Module class', async () => {
    const runtime = await createRuntime(__filename);
    const Module = runtime.requireModule(runtime.__mockRootPath, 'module');

    expect(() => new Module()).not.toThrow();
  });

  it('caches Module correctly', async () => {
    const runtime = await createRuntime(__filename);
    const Module1 = runtime.requireModule(runtime.__mockRootPath, 'module');
    const Module2 = runtime.requireModule(runtime.__mockRootPath, 'module');

    expect(Module1).toBe(Module2);
  });

  it('does not cache modules that throw during evaluation', async () => {
    const runtime = await createRuntime(__filename);
    expect(() =>
      runtime.requireModule(runtime.__mockRootPath, 'throwing'),
    ).toThrow('throwing');
    expect(() =>
      runtime.requireModule(runtime.__mockRootPath, 'throwing'),
    ).toThrow('throwing');
  });

  it('overrides module.createRequire', async () => {
    const runtime = await createRuntime(__filename);
    const exports = runtime.requireModule(runtime.__mockRootPath, 'module');

    expect(exports.createRequire).not.toBe(createRequire);

    // createRequire with string
    {
      const customRequire = exports.createRequire(runtime.__mockRootPath);
      expect(customRequire('./create_require_module').foo).toBe('foo');
    }

    // createRequire with URL object
    {
      const customRequire = exports.createRequire(
        pathToFileURL(runtime.__mockRootPath),
      );
      expect(customRequire('./create_require_module').foo).toBe('foo');
    }

    // createRequire with file URL string
    {
      const customRequire = exports.createRequire(
        pathToFileURL(runtime.__mockRootPath).toString(),
      );
      expect(customRequire('./create_require_module').foo).toBe('foo');
    }

    // createRequire with absolute module path
    {
      const customRequire = exports.createRequire(runtime.__mockRootPath);
      expect(customRequire('./create_require_module').foo).toBe('foo');
    }

    expect(exports.syncBuiltinESMExports).not.toThrow();
    expect(exports.builtinModules).toEqual(builtinModules);
  });
});
describe('Runtime requireModule module.children', () => {
  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  it('records loaded modules on the requiring parent, deduplicated', async () => {
    const runtime = await createRuntime(__filename);
    const parentModule = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenParentModule',
    );
    expect(parentModule.children).toHaveLength(1);
    expect(parentModule.children[0].exports).toBe(
      runtime.requireModule(runtime.__mockRootPath, 'RegularModule'),
    );
  });

  it('does not record core modules', async () => {
    const runtime = await createRuntime(__filename);
    const parentModule = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenParentModule',
    );
    expect(
      parentModule.children.map(childModule => childModule.id),
    ).not.toContain('node:path');
  });

  it('records a registry hit on the second parent as well', async () => {
    const runtime = await createRuntime(__filename);
    const firstParent = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenParentModule',
    );
    const secondParent = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenSecondParentModule',
    );
    expect(secondParent.children).toHaveLength(1);
    expect(secondParent.children[0]).toBe(firstParent.children[0]);
  });

  it('removes a child again when its load throws', async () => {
    const runtime = await createRuntime(__filename);
    const parentModule = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenFailedChildModule',
    );
    expect(parentModule.children).toHaveLength(0);
  });

  it('keeps children while the test file runs and releases them on teardown', async () => {
    const runtime = await createRuntime(__filename);
    const parentModule = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenParentModule',
    );
    runtime.resetModules();
    expect(parentModule.children).toHaveLength(1);

    const reloadedParentModule = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenParentModule',
    );
    expect(reloadedParentModule.children).toHaveLength(1);

    let isolatedParentModule;
    runtime.isolateModules(() => {
      isolatedParentModule = runtime.requireModule(
        runtime.__mockRootPath,
        'ChildrenParentModule',
      );
    });
    expect(isolatedParentModule.children).toHaveLength(1);

    runtime.teardown();
    expect(parentModule.children).toHaveLength(0);
    expect(reloadedParentModule.children).toHaveLength(0);
    expect(isolatedParentModule.children).toHaveLength(0);
  });

  testWithSyncEsm('records a require()d ES module', async () => {
    const runtime = await createRuntime(__filename);
    const {esmExports, module: parentModule} = runtime.requireModule(
      runtime.__mockRootPath,
      'ChildrenEsmParentModule',
    );
    expect(esmExports.childEsmValue).toBe(42);
    expect(parentModule.children).toHaveLength(1);
    expect(parentModule.children[0].exports).toBe(esmExports);
  });

  testWithSyncEsm(
    'records a require()d ES module inside isolateModules',
    async () => {
      const runtime = await createRuntime(__filename);
      let parentModule;
      runtime.isolateModules(() => {
        parentModule = runtime.requireModule(
          runtime.__mockRootPath,
          'ChildrenEsmParentModule',
        ).module;
      });
      expect(parentModule.children).toHaveLength(1);
      expect(parentModule.children[0].exports.childEsmValue).toBe(42);
    },
  );
});

// A specifier that differs from the file on disk only by case resolves on a
// case-insensitive file system (macOS, Windows) but throws on a case-sensitive
// one, so the module lookup is mocked to return the casing that is on disk.
// That makes these assertions behave the same on both flavours of file system.
describe('Runtime module casing warnings', () => {
  let createRuntime;

  const mismatch = (runtime, resolved) =>
    jest
      .spyOn(runtime._resolution.resolver, 'resolveModuleFromDirIfExists')
      .mockReturnValue(resolved);

  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('warns through the test console when a module resolves with different casing', async () => {
    const runtime = await createRuntime(__filename);
    const resolved = path.join(__dirname, 'test_root', 'RegularModule.js');
    mismatch(runtime, resolved);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    runtime.requireModule(runtime.__mockRootPath, 'Regularmodule');

    expect(warn.mock.calls).toEqual([
      [`Module Regularmodule resolved, but has different casing: ${resolved}`],
    ]);
  });

  it('warns through the test console when that module fails to load', async () => {
    const runtime = await createRuntime(__filename);
    const resolved = path.join(__dirname, 'test_root', 'throwing.js');
    mismatch(runtime, resolved);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(() =>
      runtime.requireModule(runtime.__mockRootPath, 'Throwing'),
    ).toThrow('throwing');

    expect(warn.mock.calls).toEqual([
      [`Module Throwing resolved, but has different casing: ${resolved}`],
    ]);
  });

  it('drains the pending warnings when the module cannot be found', async () => {
    const runtime = await createRuntime(__filename);
    const pending = [
      `Module Missing resolved, but has different casing: ${path.join(__dirname, 'test_root', 'missing.js')}`,
    ];
    jest
      .spyOn(runtime._resolution, 'getModuleCasingWarnings')
      .mockReturnValue(pending);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(() =>
      runtime.requireModuleOrMock(runtime.__mockRootPath, 'DefinitelyMissing'),
    ).toThrow(/Cannot find module 'DefinitelyMissing'/);

    expect(new Set(warn.mock.calls.map(([warning]) => warning))).toEqual(
      new Set(pending),
    );
  });
});
