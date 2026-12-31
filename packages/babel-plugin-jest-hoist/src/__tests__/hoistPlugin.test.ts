/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import Module from 'node:module';
import {pathToFileURL} from 'node:url';
import * as path from 'path';
import prettier from '@prettier/sync';
import pluginTester from 'babel-plugin-tester';
import type {Options} from 'prettier';
import babelPluginJestHoist from '..';

const prettierOptions: Options = {
  ...prettier.resolveConfig(__filename),
  filepath: __filename,
  parser: 'babel-ts',
};

const formatResult = (code: string) => prettier.format(code, prettierOptions);

// We need to use the Node.js implementation of `require` to load Babel 8
// packages, instead of our sandboxed implementation, because Babel 8 is
// written in ESM and we don't support require(esm) yet.
const createOriginalNodeRequire = Object.getPrototypeOf(Module).createRequire;
const originalNodeRequire = createOriginalNodeRequire(
  pathToFileURL(__filename),
);

describe('babel 7', () => {
  defineTests({
    babel: require('@babel/core'),
    pluginTransformCommonjs: require('@babel/plugin-transform-modules-commonjs')
      .default,
    presetReact: require('@babel/preset-react').default,
    presetTypescript: require('@babel/preset-typescript').default,
  });
});

describe('babel 8', () => {
  defineTests({
    babel: originalNodeRequire('@babel-8/core'),
    pluginTransformCommonjs: originalNodeRequire(
      '@babel-8/plugin-transform-modules-commonjs',
    ),
    presetReact: originalNodeRequire('@babel-8/preset-react'),
    presetTypescript: originalNodeRequire('@babel-8/preset-typescript'),
  });
});

function defineTests({
  babel,
  pluginTransformCommonjs,
  presetReact,
  presetTypescript,
}: {
  babel: typeof import('@babel/core');
  pluginTransformCommonjs: any;
  presetReact: any;
  presetTypescript: any;
}) {
  const commonjsOptions = {
    babelrc: false,
    configFile: false,
    plugins: [pluginTransformCommonjs],
  };

  pluginTester({
    babel,
    plugin: babelPluginJestHoist,
    pluginName: 'babel-plugin-jest-hoist',
    tests: {
      /* eslint-disable sort-keys */
      'automatic react runtime': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          filename: path.resolve(__dirname, '../file.js'),
          presets: [[presetReact, {development: true, runtime: 'automatic'}]],
        },
        code: formatResult(`
          jest.mock('./App', () => () => <div>Hello world</div>);
        `),
        formatResult(code) {
          // replace the filename with something that will be the same across OSes and machine
          const codeWithoutSystemPath = code.replace(
            /var _jsxFileName = ".*";/,
            'var _jsxFileName = "/root/project/src/file.js";',
          );

          return formatResult(codeWithoutSystemPath);
        },
        snapshot: true,
      },
      'top level mocking': {
        code: formatResult(`
          require('x');

          jest.enableAutomock();
          jest.disableAutomock();
        `),
        formatResult,
        snapshot: true,
      },
      'within a block': {
        code: formatResult(`
          beforeEach(() => {
            require('x')
            jest.mock('someNode')
          })
        `),
        formatResult,
        snapshot: true,
      },
      'within a block with no siblings': {
        code: formatResult(`
          beforeEach(() => {
            jest.mock('someNode')
          })
        `),
        formatResult,
        snapshot: true,
      },

      'required `jest` within `jest`': {
        code: formatResult(`
          const {jest} = require('@jest/globals');

          jest.mock('some-module', () => {
            jest.requireActual('some-module');
          });
        `),
        formatResult,
        snapshot: true,
      },
      'variable declared together with others': {
        code: formatResult(`
          require('x');

          const value = 1, other = require('y');
          jest.mock('a', () => value);
        `),
        formatResult,
        snapshot: true,
      },
      'exported variable used by a mock factory': {
        code: formatResult(`
          require('x');

          export const value = 1;
          jest.mock('a', () => value);
        `),
        formatResult,
        snapshot: true,
      },
      'comment on a variable used by a mock factory': {
        code: formatResult(`
          require('x');

          // explains the value
          const value = 1;
          jest.mock('a', () => value);
        `),
        formatResult,
        snapshot: true,
      },
      'variable used by a mock factory within another mock factory': {
        code: formatResult(`
          jest.mock('a', () => {
            const actual = require('b');
            const value = 1;
            jest.mock('b', () => value);
            return actual;
          });

          require('a');
        `),
        formatResult,
        snapshot: true,
      },
      'hoisted call within a mock factory': {
        code: formatResult(`
          require('a');

          jest.mock('a', () => {
            const x = require('x');
            jest.mock('x', () => 'mocked');
            return x;
          });
        `),
        formatResult,
        snapshot: true,
      },
      'exported variable used by a mock factory below a `require` call': {
        code: formatResult(`
          require('a');

          export const value = 1, other = 2;
          jest.mock('a', () => value);
        `),
        formatResult,
        snapshot: true,
      },
      'comment below a variable used by a mock factory': {
        code: formatResult(`
          require('x');

          const value = 1;
          /* istanbul ignore next */
          if (process.env.DEBUG) console.log(value);
          jest.mock('a', () => value);
        `),
        formatResult,
        snapshot: true,
      },
      'comments on variables used by a mock factory': {
        code: formatResult(`
          require('x');

          // above both
          const first = 1,
            second = 2;
          jest.mock('a', () => [first, second]);

          const last = 3; // on its line
          jest.mock('b', () => last);
        `),
        formatResult,
        snapshot: true,
      },
      'comments that follow a variable used by a mock factory': {
        // Not formatted: the first comment has to stay on the line of `first`.
        code: [
          "jest.mock('a', () => [first, last]);",
          "require('x');",
          "const first = 1; /* istanbul ignore next */ if (first) require('y');",
          'const last = 2;',
          '/* c8 ignore stop */',
        ].join('\n'),
        formatResult,
        snapshot: true,
      },
      'exported variables that are all used by a mock factory': {
        code: formatResult(`
          require('a');

          export const first = 1, second = 2;
          jest.mock('a', () => [first, second]);
        `),
        formatResult,
        snapshot: true,
      },
      'imported jest.mock within jest.mock': {
        code: formatResult(`
          import {jest} from '@jest/globals';

          jest.mock('some-module', () => {
            jest.mock('some-module');
          });
        `),
        formatResult,
        snapshot: true,
      },
      'global jest.mock within jest.mock': {
        code: formatResult(`
          jest.mock('some-module', () => {
            jest.mock('some-module');
          });
        `),
        formatResult,
        snapshot: true,
      },
      'imported jest.requireActual in jest.mock': {
        code: formatResult(`
          import {jest} from '@jest/globals';

          jest.mock('some-module', () => {
            jest.requireActual('some-module');
          });

          jest.requireActual('some-module');
        `),
        formatResult,
        snapshot: true,
      },
      'namespace import of `@jest/globals` within a mock factory': {
        code: formatResult(`
          import * as JestGlobals from '@jest/globals';

          JestGlobals.jest.mock('a', () => ({fn: JestGlobals.jest.fn()}));
        `),
        formatResult,
        snapshot: true,
      },
      'imported `jest` within a mock factory inside a function': {
        code: formatResult(`
          import {jest} from '@jest/globals';

          beforeEach(() => {
            require('x');
            jest.mock('a', () => ({fn: jest.fn()}));
          });
        `),
        formatResult,
        snapshot: true,
      },
      'nested mock factories that use an imported `jest`': {
        code: formatResult(`
          import {jest} from '@jest/globals';

          jest.mock('a', () => {
            jest.mock('b', () => jest.fn());
            return jest.fn();
          });
        `),
        formatResult,
        snapshot: true,
      },
      'imports of `jest` with a `mock` prefix within a mock factory': {
        code: formatResult(`
          import {jest as mockJest} from '@jest/globals';
          import * as mockGlobals from '@jest/globals';

          mockJest.mock('./a', () => [mockJest.fn(), mockGlobals.jest.fn()]);
        `),
        formatResult,
        snapshot: true,
      },
      'other imports from `@jest/globals` within a mock factory': {
        code: formatResult(`
          import * as JestGlobals from '@jest/globals';
          import {expect, jest, test as renamedTest} from '@jest/globals';

          jest.mock('a', () => [
            expect.anything(),
            expect(1),
            renamedTest,
            JestGlobals.expect.anything(),
            JestGlobals?.jest.fn(),
          ]);
        `),
        formatResult,
        snapshot: true,
      },
      'nested mock factories that use `expect` from `@jest/globals`': {
        code: formatResult(`
          import {expect, jest} from '@jest/globals';

          jest.mock('a', () => {
            jest.mock('b', () => expect.anything());
            return expect.anything();
          });
        `),
        formatResult,
        snapshot: true,
      },
      'import from `@jest/globals` with a `mock` prefix within a mock factory':
        {
          code: formatResult(`
          import {expect as mockExpect, jest} from '@jest/globals';

          jest.mock('a', () => mockExpect.anything());
        `),
          formatResult,
          snapshot: true,
        },
      'shadowed `expect` within a mock factory': {
        code: formatResult(`
          import {expect, jest} from '@jest/globals';

          jest.mock('a', () => {
            const expect = {anything: () => 'own'};
            return expect.anything();
          });
        `),
        formatResult,
        snapshot: true,
      },
      'default property of a `@jest/globals` namespace within a mock factory': {
        code: formatResult(`
          import * as JestGlobals from '@jest/globals';

          jest.mock('a', () => JestGlobals.default);
        `),
        error:
          /cannot use `JestGlobals.default`: `@jest\/globals` has no default export/,
      },
      'update of a `@jest/globals` import within a mock factory': {
        code: formatResult(`
          import {expect} from '@jest/globals';

          jest.mock('a', () => {
            expect++;
          });
        `),
        error:
          /cannot write to `expect`, which is imported from `@jest\/globals`/,
      },
      'assignment to a property of a `@jest/globals` namespace within a mock factory':
        {
          code: formatResult(`
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => {
              JestGlobals.expect = () => {};
            });
          `),
          error:
            /cannot write to `JestGlobals.expect`, which is imported from `@jest\/globals`/,
        },
      'assignment to `jest` of a `@jest/globals` namespace within a mock factory':
        {
          code: formatResult(`
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => {
              [JestGlobals.jest] = [];
            });
          `),
          error:
            /cannot write to `JestGlobals.jest`, which is imported from `@jest\/globals`/,
        },
      'default property of a `@jest/globals` namespace by destructuring within a mock factory':
        {
          code: formatResult(`
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => {
              const {default: globals} = JestGlobals;
              return globals;
            });
          `),
          error: /cannot use `JestGlobals.default`/,
        },
      'default property with a string key in a destructuring assignment of a `@jest/globals` namespace within a mock factory':
        {
          code: formatResult(`
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => {
              let globals;
              ({'default': globals} = JestGlobals);
              return globals;
            });
          `),
          error: /cannot use `JestGlobals.default`/,
        },
      'default property with a template literal key of a `@jest/globals` namespace within a mock factory':
        {
          code: formatResult(`
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => JestGlobals[\`default\`]);
          `),
          error: /cannot use `JestGlobals.default`/,
        },
      'default property in a parameter default of a `@jest/globals` namespace within a mock factory':
        {
          code: formatResult(`
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => {
              const read = ({default: globals} = JestGlobals) => globals;
              return read();
            });
          `),
          error: /cannot use `JestGlobals.default`/,
        },
      'default property through an optional chain of a `@jest/globals` namespace within a mock factory':
        {
          code: formatResult(`
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => JestGlobals?.default);
          `),
          error: /cannot use `JestGlobals.default`/,
        },
      'default property through a cast of a `@jest/globals` namespace within a mock factory':
        {
          babelOptions: {
            babelrc: false,
            configFile: false,
            filename: path.resolve(__dirname, '../file.ts'),
            presets: [presetTypescript],
          },
          code: `
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => (JestGlobals as any).default);
          `,
          error: /cannot use `JestGlobals.default`/,
        },
      'read through a cast of a `@jest/globals` namespace within a mock factory':
        {
          babelOptions: {
            babelrc: false,
            configFile: false,
            filename: path.resolve(__dirname, '../file.ts'),
            presets: [presetTypescript],
          },
          code: `
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => (JestGlobals as any).expect);
          `,
          formatResult,
          snapshot: true,
        },
      'default property of a named `@jest/globals` import within a mock factory':
        {
          code: formatResult(`
            import {expect} from '@jest/globals';

            jest.mock('a', () => {
              const {default: value} = expect;
              return value;
            });
          `),
          formatResult,
          snapshot: true,
        },
      'assignment to a `@jest/globals` import within a mock factory': {
        code: formatResult(`
          import {expect} from '@jest/globals';

          jest.mock('a', () => {
            expect = () => {};
          });
        `),
        error:
          /cannot write to `expect`, which is imported from `@jest\/globals`/,
      },
      'assignment through a cast to a `@jest/globals` namespace within a mock factory':
        {
          babelOptions: {
            babelrc: false,
            configFile: false,
            filename: path.resolve(__dirname, '../file.ts'),
            presets: [presetTypescript],
          },
          code: `
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => {
              (JestGlobals as any).expect = () => {};
            });
          `,
          error: /cannot write to `\(JestGlobals as any\)\.expect`/,
        },
      '`delete` through an optional chain of a `@jest/globals` namespace within a mock factory':
        {
          code: formatResult(`
            import * as JestGlobals from '@jest/globals';

            jest.mock('a', () => {
              delete JestGlobals?.it;
            });
          `),
          error: /cannot write to `JestGlobals\?\.it`/,
        },
      'default import of `@jest/globals` within a mock factory': {
        code: formatResult(`
          import JestGlobals from '@jest/globals';

          jest.mock('a', () => JestGlobals.expect.anything());
        `),
        error: /Invalid variable access: JestGlobals/,
      },
      'default import of `@jest/globals` by name within a mock factory': {
        code: formatResult(`
          import {default as JestGlobals} from '@jest/globals';

          jest.mock('a', () => JestGlobals.expect.anything());
        `),
        error: /Invalid variable access: JestGlobals/,
      },
      'import from another module within a mock factory': {
        code: formatResult(`
          import {expect} from 'expect';

          jest.mock('a', () => expect.anything());
        `),
        error: /Invalid variable access: expect/,
      },
      'shadowed `jest` within a mock factory': {
        code: formatResult(`
          import {jest} from '@jest/globals';

          jest.mock('a', () => {
            const jest = {fn: () => 'own'};
            return jest.fn();
          });
        `),
        formatResult,
        snapshot: true,
      },
      'global jest.requireActual in jest.mock': {
        code: formatResult(`
          jest.mock('some-module', () => {
            jest.requireActual('some-module');
          });

          jest.requireActual('some-module');
        `),
        formatResult,
        snapshot: true,
      },
      'variable used by a mock factory that reads another variable': {
        code: formatResult(`
          require('x');

          const base = 1;
          const value = {base};
          jest.mock('a', () => value);
        `),
        formatResult,
        snapshot: true,
      },
      'function used by a mock factory that reads a variable that is not constant':
        {
          code: formatResult(`
            const base = require('x');
            const getBase = () => base;
            jest.mock('a', () => getBase);
          `),
          formatResult,
          snapshot: true,
        },
      'variable with a type assertion that is declared below the mock factory':
        {
          babelOptions: {
            babelrc: false,
            configFile: false,
            filename: path.resolve(__dirname, '../file.ts'),
            presets: [presetTypescript],
          },
          code: formatResult(`
            jest.mock('a', () => value);

            const value = {a: 1} as const;
          `),
          formatResult,
          snapshot: true,
        },
      'constant used by a mock factory that reads a variable that cannot move':
        {
          code: formatResult(`
            const base = 1;
            var mockNavigate = jest.fn();
            var navigation = {base, navigate: mockNavigate};
            var screen = {navigation};
            jest.mock('./a', () => screen);
          `),
          formatResult,
          snapshot: true,
        },
      'constant used by a mock factory that reads a class and a namespace import':
        {
          code: formatResult(`
            import * as icons from './icons';

            class Screen {}
            const withIcons = {icons};
            const withClass = {Screen};
            const value = {withClass, withIcons};
            jest.mock('./a', () => value);
          `),
          formatResult,
          snapshot: true,
        },
      'TS typeof usage in jest.mock': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          filename: path.resolve(__dirname, '../file.ts'),
          presets: [presetTypescript],
        },
        code: formatResult(`
          jest.mock('some-module', () => {
            const actual = jest.requireActual('some-module');

            return jest.fn<typeof actual.method>();
          });
        `),
        formatResult,
        snapshot: true,
      },
      'exported variables used by a mock factory with the CommonJS transform': {
        babelOptions: commonjsOptions,
        code: formatResult(`
          export const value = 1;
          export const other = 2;
          const renamed = 3;

          jest.mock('a', () => [value, renamed]);

          export {renamed as first, renamed as second};
        `),
        formatResult,
        snapshot: true,
      },
      'exported variables declared together with the CommonJS transform': {
        babelOptions: commonjsOptions,
        code: formatResult(`
          export const value = 1,
            other = 2;
          /* istanbul ignore next */
          if (globalThis.log) log();
          export const first = 3,
            second = load();

          jest.mock('a', () => [value, other, first]);
        `),
        formatResult,
        snapshot: true,
      },
      'variable of a `for` statement used by a mock factory': {
        code: formatResult(`
          for (var value = 1; ; ) break;
          jest.mock('a', () => value);
        `),
        formatResult,
        snapshot: true,
      },
      'jest.spyOn call on the imported module': {
        code: formatResult(`
          jest.mock('some-module', () => {
            const module = jest.requireActual('some-module');
            jest.spyOn(module, 'add');
            return module;
          });
        `),
        formatResult,
        snapshot: true,
      },
      'jest.spyOn call in class constructor': {
        code: formatResult(`
          jest.mock('some-module', () => {
            const Actual = jest.requireActual('some-module');
            return class Mocked extends Actual {
              constructor() {
                super();
                jest.spyOn(this, 'add');
              }
            };
          });
        `),
        formatResult,
        snapshot: true,
      },
      'constant used by a mock factory that reads a function, a parameter and the variable of a `catch`':
        {
          code: formatResult(`
            function create() {
              return 1;
            }

            function run(parameter) {
              require('x');
              const fromFunction = create;
              const fromParameter = parameter;
              jest.mock('a', () => [fromFunction, fromParameter]);

              try {
                require('y');
              } catch (error) {
                require('z');
                const fromCatch = error;
                jest.mock('b', () => fromCatch);
              }
            }
          `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that reads a constant of its block': {
        code: formatResult(`
          const useMock = true;
          if (useMock) jest.mock('./dep');
        `),
        formatResult,
        snapshot: true,
      },
    },
    /* eslint-enable */
    titleNumbering: false,
  });
}
