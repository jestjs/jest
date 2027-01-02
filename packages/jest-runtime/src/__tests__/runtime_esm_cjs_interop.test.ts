/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {replacePathSepForRegex} from 'jest-regex-util';
import {
  hasSyncEsm,
  testWithSyncEsm,
  testWithVmEsm,
  testWithoutSyncEsm,
} from '@jest/test-utils';

const ROOT_DIR = path.join(__dirname, 'test_esm_interop_root');
const FROM = path.join(ROOT_DIR, 'test.js');

let createRuntime: (
  filename: string,
  config?: Record<string, unknown>,
) => Promise<any>;

describe('Runtime loadCjsAsEsm', () => {
  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  testWithVmEsm(
    'uses the full module.exports as default for __esModule CJS (Node-aligned, no unwrapping)',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-babel-esmodule.mjs',
      )) as any;
      // default is the whole module.exports, matching Node's native behavior
      expect(m.namespace.default).toEqual(
        expect.objectContaining({default: 42, named: 'hello'}),
      );
    },
  );

  testWithVmEsm(
    'exposes __esModule as a named export, matching Node behavior',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-babel-esmodule.mjs',
      )) as any;
      expect(m.namespace.__esModule).toBe(true);
    },
  );

  testWithVmEsm(
    'exposes named exports alongside default for __esModule CJS',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-babel-esmodule.mjs',
      )) as any;
      expect(m.namespace.named).toBe('hello');
    },
  );

  testWithVmEsm(
    'uses full module.exports as default for __esModule CJS with no .default (tslib-style)',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-esmodule-no-default.mjs',
      )) as any;
      expect(m.namespace.default).toEqual(
        expect.objectContaining({helper: expect.any(Function), value: 99}),
      );
    },
  );

  testWithVmEsm(
    'uses the full module.exports as default for plain CJS',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-plain-cjs.mjs',
      )) as any;
      expect(m.namespace.default).toEqual({
        double: expect.any(Function),
        value: 7,
      });
    },
  );

  testWithVmEsm(
    'exposes named exports from plain CJS module.exports keys',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-plain-cjs.mjs',
      )) as any;
      expect(m.namespace.value).toBe(7);
      expect(m.namespace.double(10)).toBe(20);
    },
  );

  testWithVmEsm(
    'shares singleton state across multiple ESM importers of the same CJS module',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const mA = (await runtime.unstable_importModule(
        FROM,
        './import-stateful-a.mjs',
      )) as any;
      mA.namespace.increment();
      mA.namespace.increment();
      const mB = (await runtime.unstable_importModule(
        FROM,
        './import-stateful-b.mjs',
      )) as any;
      expect(mB.namespace.getCount()).toBe(2);
    },
  );
});

describe('Runtime loadCjsAsEsm module.exports unwrapping', () => {
  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  testWithSyncEsm(
    'require()s a ESM module exporting "module.exports"',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const first = runtime.requireModule(
        FROM,
        './module-exports-export-name.mjs',
      );
      expect(first).toEqual({fromModuleExports: true});
      expect(first.named).toBeUndefined();

      // Second require is served from the ESM registry, which must apply the
      // same unwrapping as the cold path above.
      const second = runtime.requireModule(
        FROM,
        './module-exports-export-name.mjs',
      );
      expect(second).toBe(first);
    },
  );
});

describe('Runtime loadCjsAsEsm SyntaxError fallback', () => {
  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  testWithVmEsm(
    'loads a .js file with ESM syntax that has no "type":"module" marker',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-fake-esm-js.mjs',
      )) as any;
      expect(m.namespace.fakeEsmValue).toBe(123);
    },
  );

  testWithSyncEsm(
    'require()s a .js file with ESM syntax that has no "type":"module" marker',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const ns = runtime.requireModule(FROM, './fake-esm-js.js');
      expect(ns.fakeEsmValue).toBe(123);
    },
  );

  // node_modules files are not transformed, so a .js file with ESM syntax
  // has no "type":"module" and compileFunction rejects it. The fallback must
  // detect the ESM syntax and load it as a native SourceTextModule.
  testWithVmEsm(
    'falls back to native ESM for an untransformed node_modules .js file with ESM syntax',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-esm-no-marker.mjs',
      )) as any;
      expect(m.namespace.esmNoMarkerValue).toBe(456);
    },
  );

  testWithSyncEsm(
    'require()s an untransformed node_modules .js file with ESM syntax',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const ns = runtime.requireModule(FROM, 'esm-no-marker');
      expect(ns.esmNoMarkerValue).toBe(456);
    },
  );

  testWithSyncEsm(
    "records an ESM-fallback module on the requiring module's children",
    async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
      });
      const {noMarkerExports, module: parentModule} = runtime.requireModule(
        FROM,
        './requires-esm-no-marker.cjs',
      );
      expect(noMarkerExports.esmNoMarkerValue).toBe(456);
      expect(parentModule.children).toHaveLength(1);
      expect(parentModule.children[0].exports).toBe(noMarkerExports);
    },
  );

  describe('moduleNameMapper that also matches the mapped file', () => {
    const chainedMapper = {
      'mapper-chain-a\\.cjs$': path.join(ROOT_DIR, 'mapper-chain-b.cjs'),
      'mapper-chain-b\\.cjs$': path.join(ROOT_DIR, 'mapper-chain-c.cjs'),
    };

    testWithVmEsm(
      'applies once to a CommonJS file that ESM imports',
      async () => {
        const runtime = await createRuntime(__filename, {
          moduleNameMapper: chainedMapper,
          rootDir: ROOT_DIR,
        });
        const m = (await runtime.unstable_importModule(
          FROM,
          './import-mapper-chain.mjs',
        )) as any;
        expect(m.namespace.default).toBe('b');
      },
    );

    testWithVmEsm('may match its own result', async () => {
      const runtime = await createRuntime(__filename, {
        moduleNameMapper: {'^(.*)\\.cjs$': '$1.stub.cjs'},
        rootDir: ROOT_DIR,
      });
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-mapper-self.mjs',
      )) as any;
      expect(m.namespace.default).toBe('stub');
    });

    testWithVmEsm(
      'does not apply mocks of other files in the chain',
      async () => {
        const runtime = await createRuntime(__filename, {
          moduleNameMapper: chainedMapper,
          rootDir: ROOT_DIR,
        });
        runtime.setMock(FROM, './mapper-chain-b.cjs', () => 'mocked request');
        runtime.setMock(FROM, './mapper-chain-c.cjs', () => 'mocked file');
        const m = (await runtime.unstable_importModule(
          FROM,
          './import-mapper-chain.mjs',
        )) as any;
        expect(m.namespace.default).toBe('b');
      },
    );

    testWithSyncEsm('automocks the file that the import maps to', async () => {
      const runtime = await createRuntime(__filename, {
        automock: true,
        moduleNameMapper: chainedMapper,
        rootDir: ROOT_DIR,
      });
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-mapper-chain.mjs',
      )) as any;
      expect(m.namespace.default).toBe('b');
    });
  });

  describe('a file whose require() meets ESM syntax that nothing can load', () => {
    const requireEsmErrorFor = (...segments: Array<string>) =>
      expect.objectContaining({
        code: 'ERR_REQUIRE_ESM',
        message: expect.stringContaining(
          `Must use import to load ES Module: ${path.join(ROOT_DIR, ...segments)}`,
        ),
      });

    testWithoutSyncEsm(
      'throws ERR_REQUIRE_ESM for the required file when CommonJS requires it',
      async () => {
        const runtime = await createRuntime(__filename, {
          rootDir: ROOT_DIR,
          transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
        });
        expect(() =>
          runtime.requireModule(FROM, './requires-esm-no-marker.cjs'),
        ).toThrow(
          requireEsmErrorFor('node_modules', 'esm-no-marker', 'index.js'),
        );
      },
    );

    (hasSyncEsm ? test.skip : testWithVmEsm)(
      'rejects with ERR_REQUIRE_ESM for the required file when ESM imports the CommonJS file',
      async () => {
        const runtime = await createRuntime(__filename, {
          rootDir: ROOT_DIR,
          transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
        });
        await expect(
          runtime.unstable_importModule(
            FROM,
            './import-requires-esm-no-marker.mjs',
          ),
        ).rejects.toThrow(
          requireEsmErrorFor('node_modules', 'esm-no-marker', 'index.js'),
        );
      },
    );

    test('throws ERR_REQUIRE_ESM for a manual mock loaded through jest.mock', async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transform: {},
      });
      expect(() =>
        runtime.requireModule(FROM, './requires-mocked-with-esm-syntax.cjs'),
      ).toThrow(requireEsmErrorFor('__mocks__', 'mocked-with-esm-syntax.js'));
    });

    for (const load of ['createdRequire', 'require', 'requireActual']) {
      testWithoutSyncEsm(
        `throws ERR_REQUIRE_ESM from ${load} after its file has loaded`,
        async () => {
          const runtime = await createRuntime(__filename, {
            rootDir: ROOT_DIR,
            transform: {},
          });
          const loaders = runtime.requireModule(
            FROM,
            './requires-esm-syntax-lazily.cjs',
          );
          expect(loaders[load]).toThrow(
            requireEsmErrorFor('node_modules', 'esm-no-marker', 'index.js'),
          );
        },
      );
    }

    test('throws ERR_REQUIRE_ESM for a manual mock first required after its file has loaded', async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transform: {},
      });
      const {requireMock} = runtime.requireModule(
        FROM,
        './requires-esm-syntax-lazily.cjs',
      );
      expect(requireMock).toThrow(
        requireEsmErrorFor('__mocks__', 'mocked-with-esm-syntax.js'),
      );
    });

    test('throws the CJS SyntaxError for a .cjs manual mock', async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transform: {},
      });
      const {requireCjsMock} = runtime.requireModule(
        FROM,
        './requires-esm-syntax-lazily.cjs',
      );
      expect(requireCjsMock).toThrow(
        expect.objectContaining({
          message: expect.stringContaining("Unexpected token 'export'"),
          name: 'SyntaxError',
        }),
      );
    });

    testWithVmEsm(
      'rejects with ERR_REQUIRE_ESM for a manual mock when ESM imports the file that requires it',
      async () => {
        const runtime = await createRuntime(__filename, {
          rootDir: ROOT_DIR,
          transform: {},
        });
        await expect(
          runtime.unstable_importModule(
            FROM,
            './import-requires-mocked-with-esm-syntax.mjs',
          ),
        ).rejects.toThrow(
          requireEsmErrorFor('__mocks__', 'mocked-with-esm-syntax.js'),
        );
      },
    );

    testWithSyncEsm(
      'rejects with ERR_REQUIRE_ESM for a manual mock when the file that requires it is automocked',
      async () => {
        const runtime = await createRuntime(__filename, {
          automock: true,
          rootDir: ROOT_DIR,
          transform: {},
        });
        await expect(
          runtime.unstable_importModule(
            FROM,
            './import-requires-mocked-with-esm-syntax.mjs',
          ),
        ).rejects.toThrow(
          requireEsmErrorFor('__mocks__', 'mocked-with-esm-syntax.js'),
        );
      },
    );

    testWithVmEsm(
      'rejects with ERR_REQUIRE_ESM for a manual mock of an imported CommonJS file',
      async () => {
        const runtime = await createRuntime(__filename, {
          rootDir: ROOT_DIR,
          transform: {},
        });
        const {load} = runtime.requireModule(
          FROM,
          './imports-sibling-mocked-with-esm-syntax.cjs',
        );
        await expect(load()).rejects.toThrow(
          requireEsmErrorFor('__mocks__', 'sibling-mocked-with-esm-syntax.js'),
        );
      },
    );
  });

  testWithSyncEsm(
    'deduplicates an ESM-fallback module imported via a diamond graph (same module, two importers)',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-esm-no-marker-diamond.mjs',
      )) as any;
      expect(m.namespace.fromA).toBe(456);
      expect(m.namespace.fromB).toBe(456);
    },
  );

  testWithSyncEsm(
    'require()s an ESM-marked node_modules package natively without a transform',
    async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
      });
      const ns = runtime.requireModule(FROM, 'esm-marked');
      expect(ns.esmMarkedValue).toBe(789);
    },
  );

  testWithoutSyncEsm(
    'require()s an ESM-marked node_modules package when a transform covers it',
    async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transformIgnorePatterns: [
          replacePathSepForRegex('/node_modules/(?!esm-marked/)'),
        ],
      });
      const ns = runtime.requireModule(FROM, 'esm-marked');
      expect(ns.esmMarkedValue).toBe(789);
    },
  );

  testWithoutSyncEsm(
    'throws ERR_REQUIRE_ESM for an untransformed ESM-marked package',
    async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
      });
      expect(() => runtime.requireModule(FROM, 'esm-marked')).toThrow(
        expect.objectContaining({
          code: 'ERR_REQUIRE_ESM',
          message: expect.stringContaining(
            `Must use import to load ES Module: ${path.join(ROOT_DIR, 'node_modules', 'esm-marked', 'index.js')}`,
          ),
        }),
      );
      // The error must point at the missing flag, not just the Node version:
      // on Node v24.9+ without --experimental-vm-modules, require(esm) still
      // fails inside the test runtime.
      expect(() => runtime.requireModule(FROM, 'esm-marked')).toThrow(
        '--experimental-vm-modules',
      );
    },
  );

  testWithoutSyncEsm(
    'throws a normal SyntaxError for a genuine syntax error in an ESM-marked package',
    async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
      });
      expect(() =>
        runtime.requireModule(FROM, 'esm-marked-syntax-error'),
      ).toThrow("Unexpected token ';'");
    },
  );

  // An incomplete `export {` is ESM syntax to the CJS compile, so the file
  // loads as ESM and the module compile reports the error, as in Node.
  testWithVmEsm(
    'surfaces the ESM compile error when both parsers reject the file',
    async () => {
      const runtime = await createRuntime(__filename, {
        rootDir: ROOT_DIR,
        transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
      });
      await expect(
        runtime.unstable_importModule(FROM, './import-esm-syntax-error.mjs'),
      ).rejects.toThrow('Unexpected end of input');
    },
  );

  // Runtime SyntaxError from inside the CJS body (vs. a parse-time one)
  // must not trigger the ESM fallback - surfacing the original error
  // unchanged is the right behavior.
  testWithVmEsm(
    'does not retry as ESM when the CJS body throws a runtime SyntaxError',
    async () => {
      const runtime = await createRuntime(__filename, {rootDir: ROOT_DIR});
      expect(() =>
        runtime.requireModule(FROM, './throws-syntaxerror.cjs'),
      ).toThrow('user-thrown SyntaxError from CJS body');
    },
  );
});

// A package that declares "type": "commonjs" opted out of ESM for its .js
// files. Node throws the CJS parse error instead of retrying as ESM.
describe('Runtime explicit "type": "commonjs" package', () => {
  const untransformedNodeModules = {
    rootDir: ROOT_DIR,
    transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
  };

  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  it('require() throws the CJS SyntaxError instead of retrying as ESM', async () => {
    const runtime = await createRuntime(__filename, untransformedNodeModules);
    const requireCommonjsMarked = () =>
      runtime.requireModule(FROM, 'commonjs-marked');
    expect(requireCommonjsMarked).toThrow(
      expect.objectContaining({
        message: expect.stringContaining("Unexpected token 'export'"),
        name: 'SyntaxError',
      }),
    );
    // A plain SyntaxError, not a coded error like ERR_REQUIRE_ESM.
    expect(requireCommonjsMarked).not.toThrow(
      expect.objectContaining({code: expect.anything()}),
    );
  });

  testWithVmEsm(
    'a static import fails with the CJS SyntaxError instead of loading as ESM',
    async () => {
      const runtime = await createRuntime(__filename, untransformedNodeModules);
      await expect(
        runtime.unstable_importModule(FROM, './import-commonjs-marked.mjs'),
      ).rejects.toThrow("Unexpected token 'export'");
    },
  );

  testWithVmEsm(
    'a dynamic import() rejects with the CJS SyntaxError instead of loading as ESM',
    async () => {
      const runtime = await createRuntime(__filename, untransformedNodeModules);
      const m = (await runtime.unstable_importModule(
        FROM,
        './import-commonjs-marked-dynamic.mjs',
      )) as any;
      const importResult = await m.namespace.importResult;
      expect(importResult).not.toBe('loaded-as-esm');
      expect(importResult.name).toBe('SyntaxError');
      expect(importResult.message).toContain("Unexpected token 'export'");
    },
  );

  // Package "type" governs only .js files - an .mjs file is ESM regardless.
  testWithSyncEsm(
    'require()s an .mjs file inside the package as ESM',
    async () => {
      const runtime = await createRuntime(__filename, untransformedNodeModules);
      const ns = runtime.requireModule(FROM, 'commonjs-marked/entry.mjs');
      expect(ns.esmEntry).toBe('esm-entry');
    },
  );

  testWithoutSyncEsm(
    'throws ERR_REQUIRE_ESM for an untransformed .mjs file inside the package',
    async () => {
      const runtime = await createRuntime(__filename, untransformedNodeModules);
      expect(() =>
        runtime.requireModule(FROM, 'commonjs-marked/entry.mjs'),
      ).toThrow(
        expect.objectContaining({
          code: 'ERR_REQUIRE_ESM',
        }),
      );
    },
  );
});

// The .cjs extension marks a file CommonJS regardless of package type, so
// ESM syntax in it surfaces the parse error instead of retrying as ESM.
describe('Runtime .cjs file with ESM syntax', () => {
  const untransformedNodeModules = {
    rootDir: ROOT_DIR,
    transformIgnorePatterns: [replacePathSepForRegex('/node_modules/')],
  };

  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  testWithSyncEsm('require() throws the CJS SyntaxError', async () => {
    const runtime = await createRuntime(__filename, untransformedNodeModules);
    expect(() =>
      runtime.requireModule(FROM, 'cjs-ext-pkg/esm-syntax.cjs'),
    ).toThrow(
      expect.objectContaining({
        message: expect.stringContaining("Unexpected token 'export'"),
        name: 'SyntaxError',
      }),
    );
  });

  testWithVmEsm('a static import fails with the CJS SyntaxError', async () => {
    const runtime = await createRuntime(__filename, untransformedNodeModules);
    await expect(
      runtime.unstable_importModule(FROM, './import-cjs-ext.mjs'),
    ).rejects.toThrow("Unexpected token 'export'");
  });

  // Package "type" governs only .js files, so other extensions keep the
  // syntax-based ESM fallback even inside a "type": "commonjs" package.
  testWithSyncEsm(
    'retries a .jsx file with ESM syntax as ESM despite the package type',
    async () => {
      const runtime = await createRuntime(__filename, untransformedNodeModules);
      const ns = runtime.requireModule(FROM, 'commonjs-marked/esm-syntax.jsx');
      expect(ns.jsxValue).toBe('jsx-esm');
    },
  );
});
