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
import type {PluginObj} from '@babel/core';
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

const STATEMENT_MOVES_ABOVE_VARIABLE =
  /moves to the top of its block, above a variable that it reads/;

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

function constToVar(): PluginObj {
  return {
    visitor: {
      VariableDeclaration(declaration) {
        declaration.node.kind = 'var';
      },
    },
  };
}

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
      'in a statement without a block': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) jest.mock('a');
        `),
        formatResult,
        snapshot: true,
      },
      'both branches of a statement without a block': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) jest.mock('a');
          else if (process.env.UNMOCK) jest.unmock('a');
          else jest.mock('b');
        `),
        formatResult,
        snapshot: true,
      },
      'call in a block after `else`': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) jest.mock('a');
          else {
            require('b');
            jest.mock('b');
          }
        `),
        formatResult,
        snapshot: true,
      },
      'loop without a block over its own values': {
        code: formatResult(`
          require('x');

          for (const name of ['a', 'b']) jest.mock(name, () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      'statement without a block that reads an import': {
        code: formatResult(`
          import {useMock} from './config';

          require('x');
          if (useMock) jest.mock('a');
        `),
        formatResult,
        snapshot: true,
      },
      'statement without a block that calls a function declaration': {
        code: formatResult(`
          require('x');

          if (shouldMock()) jest.mock('a');

          function shouldMock() {
            return true;
          }
        `),
        formatResult,
        snapshot: true,
      },
      'statement without a block that reads a variable of an outer function': {
        code: formatResult(`
          const useMock = true;

          beforeEach(() => {
            require('x');
            if (useMock) jest.mock('a');
          });
        `),
        formatResult,
        snapshot: true,
      },
      'loop without a block over a variable of its block': {
        code: formatResult(`
          require('x');

          const names = ['a'];
          for (const name of names) jest.mock('a');
        `),
        error: STATEMENT_MOVES_ABOVE_VARIABLE,
      },
      'statement without a block that reads an import with the CommonJS transform':
        {
          babelOptions: commonjsOptions,
          code: formatResult(`
          import a from './a';
          import {useMock} from './config';

          if (useMock) jest.mock('./a');
          a();
        `),
          error: STATEMENT_MOVES_ABOVE_VARIABLE,
        },
      'statement without a block that reads a variable hoisted for a mock factory':
        {
          code: formatResult(`
          require('x');

          const value = 1;
          if (value) jest.mock('a');
          jest.mock('b', () => value);
        `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that reads a `var`': {
        code: formatResult(`
          require('x');

          var useReal = process.env.REAL;
          if (!useReal) jest.mock('a');
        `),
        formatResult,
        snapshot: true,
      },
      'statement without a block that reads a property of a `var`': {
        code: formatResult(`
          require('x');

          var config = {mock: true};
          if (config.mock) jest.mock('a');
        `),
        error: STATEMENT_MOVES_ABOVE_VARIABLE,
      },
      'statement without a block that reads a `const` that a plugin turns into a `var`':
        {
          babelOptions: {
            babelrc: false,
            configFile: false,
            plugins: [constToVar],
          },
          code: formatResult(`
          require('x');

          const useReal = process.env.REAL;
          if (!useReal) jest.mock('a');
        `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that reads a `const` that a preset turns into a `var`':
        {
          babelOptions: {
            babelrc: false,
            configFile: false,
            presets: [() => ({plugins: [constToVar]})],
          },
          code: formatResult(`
          require('x');

          const useReal = process.env.REAL;
          if (!useReal) jest.mock('a');
        `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that reads an enum': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          filename: path.resolve(__dirname, '../file.ts'),
          presets: [presetTypescript],
        },
        code: formatResult(`
          require('x');

          enum Mode {
            On,
          }
          if (Mode.On === 0) jest.mock('a');
        `),
        error: STATEMENT_MOVES_ABOVE_VARIABLE,
      },
      'labeled statement without a block that reads a variable of its block': {
        code: formatResult(`
          require('x');

          const useMock = true;
          label: if (useMock) jest.mock('a');
        `),
        error: STATEMENT_MOVES_ABOVE_VARIABLE,
      },
      'statement without a block that reads an exported variable with the CommonJS transform':
        {
          babelOptions: commonjsOptions,
          code: formatResult(`
          import a from './a';

          export const useMock = true;
          if (useMock) jest.mock('./a');
          a();
        `),
          error: STATEMENT_MOVES_ABOVE_VARIABLE,
        },
      'loop without a block with a variable named as one of its block': {
        code: formatResult(`
          require('x');

          const index = 1;
          for (let index = 0; index < 1; index++) jest.mock('a');
        `),
        formatResult,
        snapshot: true,
      },
      'statement without a block that reads a variable of its block only on some paths':
        {
          code: formatResult(`
          require('x');

          const useMock = true;
          if (process.env.MOCK || useMock) jest.mock('a');
        `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that reads a variable of its block before a global':
        {
          code: formatResult(`
          require('x');

          const useMock = true;
          if (useMock || process.env.MOCK) jest.mock('a');
        `),
          error: STATEMENT_MOVES_ABOVE_VARIABLE,
        },
      'statement without a block that reads a property of a `var` behind a guard':
        {
          code: formatResult(`
          require('x');

          var config = {mock: true};
          if (!config || config.mock) jest.mock('a');
        `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that reads a class': {
        code: formatResult(`
          require('x');

          class Flags {
            static mock = true;
          }
          if (Flags.mock) jest.mock('a');
        `),
        error: STATEMENT_MOVES_ABOVE_VARIABLE,
      },
      'loop without a block that reads a variable of its block after its body':
        {
          code: formatResult(`
          require('x');

          const again = false;
          do jest.mock('a');
          while (again);
        `),
          error: STATEMENT_MOVES_ABOVE_VARIABLE,
        },
      'loop without a block that sets a `var` of its block before it reads it':
        {
          code: formatResult(`
            require('x');

            var index, names;
            for (index = 0, names = ['a', 'b']; index < names.length; index++)
              jest.mock(names[index], () => 1);
          `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that sets a `var` of its block before it reads it':
        {
          code: formatResult(`
            require('x');

            var config;
            if (((config = load()), config.useMock)) jest.mock('a');
          `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that sets a `var` of its block on some paths':
        {
          code: formatResult(`
            require('x');

            var config, other, count;
            if (((config ??= load()), config.useMock)) jest.mock('a');
            if ((other || (other = load()), other.useMock)) jest.mock('b');
            if ((count++, count.toFixed)) jest.mock('c');
          `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that calls a function before it reads a `var` of its block':
        {
          code: formatResult(`
            require('x');

            var config;
            if ((load(), config.useMock)) jest.mock('a');

            function load() {
              config = {useMock: true};
            }
          `),
          formatResult,
          snapshot: true,
        },
      'loop without a block that sets a `var` of its block in its body': {
        code: formatResult(`
          require('x');

          var entry;
          do if ((entry = next())) jest.mock('a');
          while (entry.more);
        `),
        formatResult,
        snapshot: true,
      },
      'statement without a block that reads a parameter declared again as a `var`':
        {
          code: formatResult(`
            function setup(options) {
              require('x');

              var options = options || {};
              if (options.useMock) jest.mock('a');
            }
          `),
          formatResult,
          snapshot: true,
        },
      'statement without a block that sets a `let` of its block': {
        code: formatResult(`
          require('x');

          let config;
          if ((config = process.env.MOCK)) jest.mock('a');
        `),
        error: STATEMENT_MOVES_ABOVE_VARIABLE,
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
        error: STATEMENT_MOVES_ABOVE_VARIABLE,
      },
    },
    /* eslint-enable */
    titleNumbering: false,
  });
}
