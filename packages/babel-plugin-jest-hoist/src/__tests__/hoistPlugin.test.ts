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

      'call that reads a value in a switch case and a static block': {
        code: formatResult(`
          switch (process.env.MODE) {
            case 'a':
              require('a');
              const file = 'a';
              jest.mock(file, () => 1);
              jest.mock('b', () => 1, {virtual: true});
          }

          class Setup {
            static {
              require('c');
              this.file = 'c';
              jest.mock(this.file, () => 1);
              jest.mock('d', () => 1, {virtual: true});
            }
          }
        `),
        formatResult,
        snapshot: true,
      },
      'variable used by a mock factory in a switch case': {
        code: formatResult(`
          switch (process.env.MOCK) {
            case 'a':
              require('x');
              jest.mock('a');
              break;
            default:
              require('y');
              const value = 1;
              jest.mock('b', () => value);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'variable used by a mock factory in a class static block': {
        code: formatResult(`
          class Setup {
            static {
              require('x');
              const value = 1;
              jest.mock('a', () => value);
            }
          }
        `),
        formatResult,
        snapshot: true,
      },
      'variable in a switch case named as one outside of it': {
        code: formatResult(`
          const value = 1;
          jest.mock('a', () => value);

          switch (process.env.MOCK) {
            default:
              const value = 2;
              jest.mock('b', () => value);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'variable of another switch case used by a mock factory': {
        code: formatResult(`
          switch (process.env.MOCK) {
            case 'a':
              const value = 1;
              jest.mock('a', () => value);
              break;
            case 'b':
              jest.mock('b', () => value);
          }
        `),
        error: /Invalid variable access: value/,
      },
      'statements without a block in a switch case and a static block': {
        code: formatResult(`
          let useMock = false;

          switch (process.env.MODE) {
            case 'a':
              require('a');
              useMock = true;
              if (useMock) jest.mock('a');
              jest.mock('b');
          }

          class Setup {
            static {
              require('c');
              this.useMock = true;
              if (this.useMock) jest.mock('c');
              jest.mock('d');
            }
          }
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
