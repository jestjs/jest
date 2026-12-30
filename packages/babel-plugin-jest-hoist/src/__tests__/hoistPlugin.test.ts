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
