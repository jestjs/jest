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
import type * as babelCore from '@babel/core';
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

// Adds a counter in front of every statement of a block, as the coverage
// plugin does.
function addCoverageCounters({template}: typeof babelCore): PluginObj {
  const buildCounter = template.statement('cov_1().s[0]++;');
  return {
    visitor: {
      ExpressionStatement(statement) {
        const isCounter = statement.node.expression.type === 'UpdateExpression';
        if (!isCounter && statement.parentPath.isBlockStatement()) {
          statement.insertBefore(buildCounter());
        }
      },
    },
  };
}

// Stores the test of an `if` in a variable, as the transform of `a ?? b` does
// for old targets.
function addTemporaryVariable({types: t}: typeof babelCore): PluginObj {
  return {
    visitor: {
      IfStatement(statement) {
        const temporary = statement.scope.generateUidIdentifier('temp');
        statement.scope.push({id: temporary});
        statement.node.test = t.assignmentExpression(
          '=',
          t.cloneNode(temporary),
          statement.node.test,
        );
      },
    },
  };
}

// Imports `jest` from `@jest/globals` under another name, for a file that
// uses the global.
function importJestObject({types: t}: typeof babelCore): PluginObj {
  return {
    visitor: {
      Program(program) {
        program.unshiftContainer(
          'body',
          t.importDeclaration(
            [t.importSpecifier(t.identifier('_jest'), t.identifier('jest'))],
            t.stringLiteral('@jest/globals'),
          ),
        );
        program.traverse({
          ReferencedIdentifier(id) {
            if (id.node.name === 'jest') {
              id.replaceWith(t.identifier('_jest'));
            }
          },
        });
        program.scope.crawl();
      },
    },
  };
}

// Replaces a function with a copy that has the same body, after the hoist
// plugin has seen the statements in it.
function replaceFunctionWithCopy({types: t}: typeof babelCore): PluginObj {
  const copies = new WeakSet<babelCore.types.Node>();
  return {
    visitor: {
      FunctionDeclaration: {
        exit(path) {
          if (copies.has(path.node)) {
            return;
          }
          const copy = t.cloneNode(path.node, false);
          copies.add(copy);
          path.replaceWith(copy);
        },
      },
    },
  };
}

// Declares the variable of a `for...of` loop in the loop body, as the
// transform of `for...of` does for old targets.
function declareLoopVariableInBody({types: t}: typeof babelCore): PluginObj {
  return {
    visitor: {
      ForOfStatement(loop) {
        const {left, body} = loop.node;
        if (!t.isVariableDeclaration(left)) {
          return;
        }
        const step = loop.scope.generateUidIdentifier('step');
        const declaration = t.variableDeclaration('var', [
          t.variableDeclarator(left.declarations[0].id, t.cloneNode(step)),
        ]);
        loop.node.left = t.variableDeclaration('const', [
          t.variableDeclarator(step),
        ]);
        loop.node.body = t.blockStatement([declaration, body]);
      },
    },
  };
}

// Wraps the test of an `if` in a call of a function that it adds to the file,
// as the transform of `typeof` does for old targets.
function addHelperCall({types: t}: typeof babelCore): PluginObj {
  return {
    visitor: {
      IfStatement(statement) {
        const programScope = statement.scope.getProgramParent();
        const helper = programScope.generateUidIdentifier('helper');
        const value = t.identifier('value');
        const declaration = t.functionDeclaration(
          helper,
          [value],
          t.blockStatement([t.returnStatement(t.cloneNode(value))]),
        );
        (programScope.block as babelCore.types.Program).body.unshift(
          declaration,
        );
        statement.node.test = t.callExpression(t.cloneNode(helper), [
          statement.node.test,
        ]);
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

      'call that reads `this` in a class static block': {
        code: formatResult(`
          class Setup {
            static {
              require('c');
              this.file = 'c';
              jest.mock(this.file, () => 1);
            }
          }
        `),
        error:
          /`jest.mock` in a class static block is hoisted to the top of its own block. This call cannot be hoisted: it uses `this`/,
      },
      'call that reads `super` in a class static block': {
        code: formatResult(`
          class Setup extends Base {
            static {
              require('c');
              jest.mock(super.file, () => 1);
            }
          }
        `),
        error: /This call cannot be hoisted: it uses `super`/,
      },
      'conditional statement in a class static block that reads `this` in a function of another call':
        {
          code: formatResult(`
            class Setup {
              static {
                if (names.some(name => this.prefix === name)) jest.mock('c');
              }
            }
          `),
          error: /This statement cannot be hoisted: it uses `this`/,
        },
      'call that reads `this` in a block within a class static block': {
        code: formatResult(`
          class Setup {
            static {
              if (process.env.MOCK) {
                this.file = 'c';
                jest.mock(this.file, () => 1);
              }
            }
          }
        `),
        error: /This call cannot be hoisted: it uses `this`/,
      },
      'call that reads a global in a class static block': {
        code: formatResult(`
          class Setup {
            static {
              require('c');
              jest.mock(require.resolve('c'), () => 1);
            }
          }
        `),
        formatResult,
        snapshot: true,
      },
      'variable used by a mock factory in a switch case': {
        code: formatResult(`
          require('x');

          switch (process.env.MOCK) {
            case 'a':
              jest.mock('a');
              break;
            default:
              jest.mock('b', () => value);
              const value = 1;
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
      'variable of a switch case read by a constant below the switch': {
        code: formatResult(`
          switch (process.env.MOCK) {
            case 'a':
              var base = 1;
          }

          const value = {base};
          jest.mock('a', () => value);
        `),
        error:
          /reads `base`, which is declared in a `switch` case.\nThe constant is hoisted above the `switch`/,
      },
      'variable of a switch case read by a constant of the next case': {
        code: formatResult(`
          switch (process.env.MOCK) {
            case 'a':
              const base = 1;
            case 'b':
              jest.mock('a', () => value);
              const value = base + 1;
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
      'call that reads `this` in a function that it calls in a class static block':
        {
          code: formatResult(`
            class Setup {
              static {
                require('c');
                this.file = 'c';
                jest.mock((() => this.file)(), () => 1);
              }
            }
          `),
          error: /This call cannot be hoisted: it uses `this`/,
        },
      'factory that reads `this` in a class static block': {
        code: formatResult(`
          class Setup {
            static {
              require('c');
              jest.mock('c', () => this.mockValue);
            }
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional mock after a conditional mock that sets the value it reads':
        {
          code: formatResult(`
          require('./c');

          if ((process.env.MOCK = load())) jest.mock('./a', () => 1);
          if (process.env.MOCK) jest.mock('./b', () => 2);
        `),
          formatResult,
          snapshot: true,
        },
      'conditional statement in a class static block': {
        code: formatResult(`
          class Setup {
            static {
              require('c');
              if (process.env.MOCK) jest.mock('c');
              jest.mock('d');
            }
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement in a class static block that reads `this`': {
        code: formatResult(`
          class Setup {
            static {
              require('c');
              this.useMock = true;
              if (this.useMock) jest.mock('c');
            }
          }
        `),
        error: /This statement cannot be hoisted: it uses `this`/,
      },
      'conditional statement in a class static block that reads a variable of the block':
        {
          code: formatResult(`
            class Setup {
              static {
                const useMock = load();
                if (useMock) jest.mock('c');
              }
            }
          `),
          error: /it uses `useMock`, which is declared in the same block/,
        },
      'switch statement with other code in a class static block': {
        code: formatResult(`
          class Setup {
            static {
              switch (process.env.MOCK) {
                case 'a':
                  setup();
                  jest.mock('a');
              }
            }
          }
        `),
        error: /it holds other code than hoisted calls/,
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
      'constant of a factory when no call in the file is hoisted': {
        code: formatResult(`
          jest.mock('a', () => value).useFakeTimers();

          const a = require('a');

          const value = 1;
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
      'module name from a constant that reads a constant': {
        code: formatResult(`
          require('x');

          const base = 'a';
          const name = base + '.js';

          jest.mock(name, () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a constant that reads a value without a constant': {
        code: formatResult(`
          const base = load();
          const name = base;

          jest.mock(name, () => 1);
        `),
        error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
      },
      'module name from a constant that a factory uses and that reads a value without a constant':
        {
          code: formatResult(`
            const base = load();
            const name = base;

            jest.mock('a', () => name);
            jest.mock(name, () => 1);
          `),
          error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
        },
      'module name from a variable that is declared below the call': {
        code: formatResult(`
          function loop() {
            jest.mock(mockName, () => mockName);
            var mockName = step.value;
          }
        `),
        error:
          /The module name of `jest.mock\(\)` uses `mockName`, which has no/,
      },
      'module name from a constant of its scope': {
        code: formatResult(`
          require('x');

          const file = './a';
          jest.mock(file, () => 1);
          jest.mock((() => file)(), () => 2);
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a parameter, a global and a function declaration': {
        code: formatResult(`
          function getName() {
            return './a';
          }

          function setup(name) {
            require('x');

            jest.mock(name, () => 1);
            jest.mock(process.env.MODULE, () => 2);
            jest.mock(getName(), () => 3);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a loop variable and a `catch` parameter': {
        code: formatResult(`
          require('x');

          for (const name of ['a', 'b']) jest.mock(name, () => 1);
          for (let index = 0; index < 2; index++) {
            jest.mock(String(index), () => 2);
          }
          try {
            load();
          } catch (error) {
            jest.mock(error.file, () => 3);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a variable without a pure value': {
        code: formatResult(`
          require('x');

          const file = load();
          jest.mock(file, () => 1);
        `),
        error: /The module name of `jest.mock\(\)` uses `file`/,
      },
      'module name from an object that the code above the call fills': {
        code: formatResult(`
          const paths = {};
          paths.a = './a';

          jest.mock(paths.a, () => 1);
        `),
        error:
          /The module name of `jest.mock\(\)` uses `paths`, which the code above the call also uses/,
      },
      'module name from an array that the code above the call fills': {
        code: formatResult(`
          const list = [];
          list.push('./a');

          jest.mock(list[0], () => 1);
        `),
        error: /uses `list`, which the code above the call also uses/,
      },
      'module name from an object that only hoisted calls use above the call': {
        code: formatResult(`
          const paths = {a: './a', b: './b'};
          jest.mock(paths.a, () => 1);

          jest.mock(paths.b, () => 2);
          paths.c = './c';
        `),
        formatResult,
        snapshot: true,
      },
      'module name that reads a value that the code above the call sets': {
        code: formatResult(`
          process.env.FILE = './a';

          jest.mock(process.env.FILE, () => 1);
        `),
        error:
          /`jest.mock` is hoisted to the top of its block. This call cannot be hoisted: it uses `process.env.FILE`, which the code above it sets/,
      },
      'module name that reads a value that the code above the call sets in a block':
        {
          code: formatResult(`
            const config = {};

            describe('a', () => {
              config.file = './a';
              jest.mock(config.file, () => 1);
            });
          `),
          error: /it uses `config.file`, which the code above it sets/,
        },
      'module name that reads an array that the code above the call fills with a method':
        {
          code: formatResult(`
            const list = [];

            describe('a', () => {
              list.push('./a');
              jest.mock(list[0], () => 1);
            });
          `),
          error:
            /it uses `list`, and the code above it calls a method of `list`/,
        },
      'module name that calls a method of an object that the code above the call uses':
        {
          code: formatResult(`
            describe('a', () => {
              fs.mkdirSync(path.resolve('b'));
              jest.mock(path.join(__dirname, 'a'), () => 1);
            });
          `),
          formatResult,
          snapshot: true,
        },
      'module name that reads an object after a method call that does not change it':
        {
          code: formatResult(`
            process.on('exit', handler);

            jest.mock(process.platform === 'win32' ? './a' : './b', () => 1);
          `),
          formatResult,
          snapshot: true,
        },
      'module name from an object that a function declaration fills': {
        code: formatResult(`
          const paths = {};
          fill();

          jest.mock(paths.a, () => 1);

          function fill() {
            paths.a = './a';
          }
        `),
        error:
          /The module name of `jest.mock\(\)` uses `paths`, which a function of the file changes/,
      },
      'module name that reads a value that a destructuring assignment above the call sets':
        {
          code: formatResult(`
            ({file: process.env.FILE} = values);

            jest.mock(process.env.FILE, () => 1);
          `),
          error: /it uses `process.env.FILE`, which the code above it sets/,
        },
      'module name that reads another value than the code above the call sets':
        {
          code: formatResult(`
            process.env.OTHER = './b';

            jest.mock(process.env.FILE, () => 1);
          `),
          formatResult,
          snapshot: true,
        },
      'module name from a function that reads a constant': {
        code: formatResult(`
          const base = './a';
          function getName() {
            return base;
          }
          require('./b');

          jest.mock(getName(), () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a function in a constant that reads a constant': {
        code: formatResult(`
          const base = './a';
          const getName = () => base;
          require('./b');

          jest.mock(getName(), () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a function that reads a value without a constant': {
        code: formatResult(`
          const base = load();
          function getName() {
            return base;
          }

          jest.mock(getName(), () => 1);
        `),
        error: /The module name of `jest.mock\(\)` uses `base`, which has no/,
      },
      'module name from a `var` of a block at the top of the file': {
        code: formatResult(`
          require('./b');
          {
            var name = './a';
            jest.mock(name, () => 1);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a `var` of a statement at the top of the file': {
        code: formatResult(`
          if (condition) var name = './b';
          jest.mock(name ?? './a', () => 1);
        `),
        error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
      },
      'module name from a parameter after a method call on it': {
        code: formatResult(`
          names.forEach(name => {
            const mockName = name.split('/').pop();
            jest.mock(name, () => mockName);
          });
        `),
        formatResult,
        snapshot: true,
      },
      'module name from an object that a function declaration fills with `Object.assign`':
        {
          code: formatResult(`
            const paths = {};
            fill();

            jest.mock(paths.a, () => 1);

            function fill() {
              Object.assign(paths, {a: './a'});
            }
          `),
          error: /uses `paths`, which a function of the file changes/,
        },
      'module name from an object that a callback in a function declaration fills':
        {
          code: formatResult(`
            const paths = {};
            fill();

            jest.mock(paths.a, () => 1);

            function fill() {
              names.forEach(name => {
                [paths.a] = [name];
              });
            }
          `),
          error: /uses `paths`, which a function of the file changes/,
        },
      'module name from a function in an object that reads a value without a constant':
        {
          code: formatResult(`
            const base = load();
            const helpers = {name: () => base};

            jest.mock(helpers.name(), () => 1);
          `),
          error: /The module name of `jest.mock\(\)` uses `base`, which has no/,
        },
      'module name from an array above a loop that holds other code': {
        code: formatResult(`
          const names = ['./a', './b'];

          for (let index = 0; index < names.length; index++) {
            log(index);
            jest.mock(names[index], () => 1);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'module name from an object above an `if` that holds other code': {
        code: formatResult(`
          const paths = {};
          paths.a = './a';

          if (condition) {
            log(paths.a);
            jest.mock(paths.a, () => 1);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'module name from an object that the code above fills, in a conditional statement without other code':
        {
          code: formatResult(`
            const paths = {};
            paths.a = './a';

            if (condition) {
              jest.mock(paths.a, () => 1);
            }
          `),
          error: /it uses `paths`, which is declared in the same block/,
        },
      'module name from a constant above a conditional statement with braces': {
        code: formatResult(`
          require('./b');
          const name = './a';

          if (process.env.CI) {
            jest.mock(name, () => 1);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a `var` that its block declares': {
        code: formatResult(`
          try {
            require('./b');
            var name = './a';
            jest.mock(name, () => 1);
          } catch {}
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a `var` that its block assigns again': {
        code: formatResult(`
          try {
            var name = './a';
            name = './b';
            jest.mock(name, () => 1);
          } catch {}
        `),
        error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
      },
      'module name from a `var` that reads a `const` of its block': {
        code: formatResult(`
          try {
            const base = './a';
            var name = base;
            jest.mock(name, () => 1);
          } catch {}
        `),
        error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
      },
      'module name from a loop variable after its loop': {
        code: formatResult(`
          for (var name of names) {
          }
          jest.mock(name, () => 1);
        `),
        error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
      },
      'module name from a `var` of a loop without braces': {
        code: formatResult(`
          for (var name of names) jest.mock(name, () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a `var` that another block declares': {
        code: formatResult(`
          if (condition) {
            var name = './a';
          }
          jest.mock(name, () => 1);
        `),
        error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
      },
      'module name from a constant that reads a `var` that another block declares':
        {
          code: formatResult(`
            if (condition) {
              var base = './a';
            }
            const name = base;
            jest.mock(name, () => 1);
          `),
          error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
        },
      'module name from a `var` of a block that holds the block of the call': {
        code: formatResult(`
          if (condition) {
            var name = './a';
            if (other) {
              require('./b');
              jest.mock(name, () => 1);
            }
          }
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a destructured constant whose default reads a value without a constant':
        {
          code: formatResult(`
            const base = load();
            const {name = base} = {};

            jest.mock(name, () => 1);
          `),
          error: /The module name of `jest.mock\(\)` uses `name`, which has no/,
        },
      'module name from a destructured constant whose default reads a constant':
        {
          code: formatResult(`
            require('./a');

            const base = './a';
            const {name = base} = {};

            jest.mock(name, () => 1);
          `),
          formatResult,
          snapshot: true,
        },
      'module name from a constant in a conditional statement': {
        code: formatResult(`
          require('./a');

          const name = './a';
          if (process.env.CI) jest.mock(name, () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      'module name from a constant of the block of a conditional statement': {
        code: formatResult(`
          require('./a');

          if (process.env.CI) {
            const name = './a';
            jest.mock(name, () => 1);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'module name from an import': {
        code: formatResult(`
          import {name} from './names';

          jest.mock(name, () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      'module name from an import with the CommonJS transform': {
        babelOptions: commonjsOptions,
        code: formatResult(`
          import {name} from './names';

          jest.mock(name, () => 1);
        `),
        error:
          /The module name of `jest.mock\(\)` uses `name`, which is imported/,
      },
      'module name from a lazy import with a type assertion': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          filename: path.resolve(__dirname, '../file.ts'),
          plugins: [[pluginTransformCommonjs, {lazy: true}]],
          presets: [presetTypescript],
        },
        code: formatResult(`
          import {name} from 'names';

          jest.mock(name as string, () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      'module name that calls an import with the CommonJS transform': {
        babelOptions: commonjsOptions,
        code: formatResult(`
          import {join} from 'path';

          jest.mock(join(__dirname, 'a'), () => 1);
        `),
        error:
          /The module name of `jest.mock\(\)` uses `join`, which is imported/,
      },
      'module name from an import that the CommonJS transform loads lazily': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          plugins: [[pluginTransformCommonjs, {lazy: true}]],
        },
        code: formatResult(`
          import {name} from 'names';

          jest.mock(name, () => 1);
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
      'conditional statement with and without a block': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) jest.mock('a');
          if (process.env.MOCK) {
            jest.mock('b');
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement above an import with the CommonJS transform': {
        babelOptions: commonjsOptions,
        code: formatResult(`
          import a from './a';

          if (process.env.MOCK) {
            jest.mock('./a');
          }
          a();
        `),
        formatResult,
        snapshot: true,
      },
      'every branch of a conditional statement': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) jest.mock('a');
          else if (process.env.UNMOCK) {
            jest.unmock('a');
          } else jest.mock('b');
        `),
        formatResult,
        snapshot: true,
      },
      'nested conditional statements': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) {
            if (process.env.DEEP) jest.mock('a');
          }
        `),
        formatResult,
        snapshot: true,
      },
      'statements with a label': {
        code: formatResult(`
          require('x');

          first: jest.mock('a');
          second: if (process.env.MOCK) jest.mock('b');
          third: {
            require('y');
            jest.mock('c');
          }
        `),
        formatResult,
        snapshot: true,
      },
      'loop over its own values': {
        code: formatResult(`
          require('x');

          for (const name of ['a', 'b']) jest.mock(name, () => 1);
        `),
        formatResult,
        snapshot: true,
      },
      '`while`, `do...while` and `for...in` loops': {
        code: formatResult(`
          require('x');

          while (hasNext()) jest.mock('a');
          do jest.mock('b');
          while (hasNext());
          for (const name in globalThis.mocks) {
            jest.mock(name, () => 1);
          }
        `),
        formatResult,
        snapshot: true,
      },
      '`with` statement': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          sourceType: 'script',
        },
        code: `
          require('x');

          with (globalThis.names) jest.mock('a');
        `,
        snapshot: true,
      },
      'switch statement': {
        code: formatResult(`
          require('x');

          switch (process.env.MODE) {
            case 'a':
              jest.mock('a');
              break;
            default:
              jest.mock('b');
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement that reads an import': {
        code: formatResult(`
          import {useMock} from './config';
          import a from './a';

          if (useMock) jest.mock('./a');
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement that reads a parameter': {
        code: formatResult(`
          function setup(useMock) {
            require('x');
            if (useMock) jest.mock('a');
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement that declares a variable for its mock factory': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) {
            const value = 1;
            jest.mock('a', () => value);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement that reads a variable hoisted for a mock factory':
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
      'loop with a variable named as one of its block': {
        code: formatResult(`
          require('x');

          const index = 1;
          for (let index = 0; index < 1; index++) jest.mock('a');
        `),
        formatResult,
        snapshot: true,
      },
      'call in a function within a conditional statement': {
        code: formatResult(`
          const useMock = true;

          if (useMock) {
            beforeEach(() => {
              require('x');
              jest.mock('a');
            });
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement without a block that reads a constant of its block':
        {
          code: formatResult(`
            const useMock = true;
            if (useMock) jest.mock('./dep');
          `),
          error:
            /cannot be hoisted: it uses `useMock`, which is declared in the same block.\nUse `jest.doMock`/,
        },
      'conditional statement with a block that reads a constant of its block': {
        code: formatResult(`
          const useMock = true;
          if (useMock) {
            jest.mock('./dep');
          }
        `),
        error:
          /cannot be hoisted: it uses `useMock`, which is declared in the same block.\nUse `jest.doMock`/,
      },
      'conditional statement that reads an import with the CommonJS transform':
        {
          babelOptions: commonjsOptions,
          code: formatResult(`
            import a from './a';
            import {useMock} from './config';

            if (useMock) jest.unmock('./a');
            a();
          `),
          error:
            /it uses a value from `.\/config`, which is loaded in the same block.\nUse `jest.dontMock`/,
        },
      'conditional statement that sets a variable of its block': {
        code: formatResult(`
          require('x');

          let entry;
          while ((entry = next())) jest.mock('a');
        `),
        error: /it uses `entry`, which is declared in the same block/,
      },
      'conditional statement that reads a variable of its block in a function that it calls':
        {
          code: formatResult(`
            require('x');

            const useMock = true;
            if ((() => useMock)()) jest.mock('a');
          `),
          error: /it uses `useMock`, which is declared in the same block/,
        },
      'conditional statement with a mock factory that reads a variable of its block':
        {
          code: formatResult(`
            require('x');

            const mockValue = load();
            if (process.env.MOCK) jest.mock('a', () => mockValue);
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement with the counters of the coverage plugin': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          plugins: [addCoverageCounters],
        },
        code: formatResult(`
          require('x');

          if (process.env.MOCK) {
            jest.mock('a');
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement that reads a global next to a function with a parameter of that name':
        {
          code: formatResult(`
            require('x');

            function log(process) {}
            if (process.env.MOCK) jest.mock('a');
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement that reads another property than the code above it sets':
        {
          code: formatResult(`
            require('x');

            process.env.NODE_ENV = 'test';
            if (process.env.MOCK) jest.mock('a');
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement that reads a property that the code above it sets':
        {
          code: formatResult(`
            require('x');

            process.env.MOCK = '1';
            if (process.env.MOCK) jest.mock('a');
          `),
          error: /it uses `process.env.MOCK`, which the code above it sets/,
        },
      'conditional statement that reads a parameter that the code above it sets':
        {
          code: formatResult(`
            function setup(options) {
              require('x');

              options = {mock: true, ...options};
              if (options.mock) {
                jest.mock('a');
              }
            }
          `),
          error: /it uses `options`, which the code above it sets/,
        },
      'conditional statement that reads a `var` declared in a `try` above it': {
        code: formatResult(`
          require('x');

          try {
            var config = load();
          } catch {}
          if (config) jest.mock('a');
        `),
        error: /it uses `config`, which is declared in the same block/,
      },
      'conditional statement that reads a variable of its block and declares one of that name':
        {
          code: formatResult(`
            require('x');

            const value = true;
            if (value) {
              const value = 1;
              jest.mock('a', () => value);
            }
          `),
          error: /it uses `value`, which is declared in the same block/,
        },
      'conditional statement with a call in a `try`': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) {
            try {
              jest.mock('a');
            } catch {}
          }
        `),
        error: /it holds other code than hoisted calls/,
      },
      'conditional statement with a call alone in its branch and other code in another branch':
        {
          code: formatResult(`
            require('x');

            if (process.env.MOCK) jest.mock('a');
            else console.log('real');
          `),
          error:
            /cannot be hoisted: it holds other code than hoisted calls.\nUse `jest.doMock`/,
        },
      'conditional statement with a call alone in its block and other code in another block':
        {
          code: formatResult(`
            require('x');

            if (process.env.MOCK) {
              jest.mock('a');
            } else {
              setup();
            }
          `),
          error: /it holds other code than hoisted calls/,
        },
      'conditional statement alone in its block and other code in another branch':
        {
          code: formatResult(`
            require('x');

            if (process.env.MOCK) {
              if (process.env.MOCK_A) jest.mock('a');
            } else setup();
          `),
          error: /it holds other code than hoisted calls/,
        },
      'conditional statement with a factory that uses a `@jest/globals` import':
        {
          code: formatResult(`
            import {expect, jest} from '@jest/globals';
            import a from './a';

            if (process.env.MOCK) jest.mock('./a', () => expect.anything());

            {
              const b = require('./b');
              if (process.env.MOCK) jest.mock('./b', () => jest.fn(expect));
            }
          `),
          formatResult,
          snapshot: true,
        },
      'switch statement with a call and other code in a `case`': {
        code: formatResult(`
          require('x');

          switch (process.env.MODE) {
            case 'mock':
              setup();
              jest.mock('a');
              break;
          }
        `),
        error: /it holds other code than hoisted calls/,
      },
      'call on an import of `@jest/globals` that another plugin adds': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          plugins: [importJestObject],
        },
        code: formatResult(`
          require('x');

          jest.mock('a');
        `),
        formatResult,
        snapshot: true,
      },
      'call on the `jest` object of a namespace import behind `?.`': {
        code: formatResult(`
          import * as JestGlobals from '@jest/globals';
          import a from 'a';

          (JestGlobals?.jest).mock('a');
        `),
        formatResult,
        snapshot: true,
      },
      'call and constant in a function that another plugin replaces': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          plugins: [replaceFunctionWithCopy],
        },
        code: formatResult(`
          function setup() {
            require('x');

            const value = 1;

            jest.mock('a', () => value);
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement with a variable that another plugin adds for its test':
        {
          babelOptions: {
            babelrc: false,
            configFile: false,
            plugins: [addTemporaryVariable],
          },
          code: formatResult(`
            require('x');

            if (process.env.MOCK) jest.mock('a');
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement with a helper function that another plugin adds for its test':
        {
          babelOptions: {
            babelrc: false,
            configFile: false,
            plugins: [addHelperCall],
          },
          code: formatResult(`
            require('x');

            if (process.env.MOCK) jest.mock('a');
          `),
          formatResult,
          snapshot: true,
        },
      'loop with its variable declared in its body by another plugin': {
        babelOptions: {
          babelrc: false,
          configFile: false,
          plugins: [declareLoopVariableInBody],
        },
        code: formatResult(`
          require('x');

          for (const name of ['a', 'b']) jest.mock(name, () => 1);
        `),
        error:
          /that holds other code is hoisted to the top of its own block. This call cannot be hoisted: it uses `name`, which is declared in the same block.\nUse `jest.doMock`/,
      },
      'conditional statement with a call that uses a variable of its own block in its module name':
        {
          code: formatResult(`
            require('x');

            if (process.env.MOCK) {
              const file = load();
              jest.mock(file, () => 1);
            }
          `),
          error: /The module name of `jest.mock\(\)` uses `file`/,
        },
      'conditional statement with a call that uses a variable of its own block in its factory':
        {
          code: formatResult(`
            require('x');

            if (process.env.MOCK) {
              const mockValue = load();
              jest.mock('a', () => mockValue);
            }
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement with names of other scopes that are variables of its block':
        {
          code: formatResult(`
            require('x');

            const name = 'x';
            const error = 'y';
            let flag;
            if (
              process.argv.some(function (value) {
                try {
                  var name = value.slice(2);
                  return name === 'mock';
                } catch (error) {
                  return error.code === 'MOCK';
                }
              })
            ) {
              jest.mock('a');
            }
            function reset() {
              flag = false;
            }
            {
              let flag = true;
              flag = !flag;
            }
            if (globalThis.flag) jest.mock('b');
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement below `Object.assign` that sets another property':
        {
          code: formatResult(`
            require('x');

            Object.assign(process.env, {NODE_ENV: 'test', 'npm-config': '1'});
            Object.assign();
            if (process.env.MOCK) jest.mock('a');
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement with a function parameter named as a variable of its block':
        {
          code: formatResult(`
            require('x');

            const name = 'x';
            if (process.argv.some(name => name === '--mock')) jest.mock('a');
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement with a default parameter that reads a variable of its block':
        {
          code: formatResult(`
            require('x');

            const name = 'x';
            if (
              process.argv.some(function (value, other = name) {
                var name = value.slice(2);
                return name === other;
              })
            ) {
              jest.mock('a');
            }
          `),
          error: /it uses `name`, which is declared in the same block/,
        },
      'conditional statement with a `switch` on a variable of its block that a `case` declares again':
        {
          code: formatResult(`
            require('x');

            const name = 'x';
            if (
              process.argv.some(value => {
                switch (name) {
                  default:
                    let name = value.slice(2);
                    return name === 'mock';
                }
              })
            ) {
              jest.mock('a');
            }
          `),
          error: /it uses `name`, which is declared in the same block/,
        },
      'conditional statement that reads a variable of its block named `coverage`':
        {
          code: formatResult(`
            require('x');

            const coverage = Boolean(process.env.COVERAGE);
            if (coverage) jest.mock('a');
          `),
          error: /it uses `coverage`, which is declared in the same block/,
        },
      'conditional statement that reads a property that the code above it deletes':
        {
          code: formatResult(`
            require('x');

            delete process.env.MOCK;
            if (process.env.MOCK) jest.mock('a');
          `),
          error: /it uses `process.env.MOCK`, which the code above it sets/,
        },
      'conditional statement that reads an object that the code above it passes to `Object.assign`':
        {
          code: formatResult(`
            require('x');

            Object.assign(process.env, {MOCK: '1'});
            if (process.env.MOCK) jest.mock('a');
          `),
          error: /it uses `process.env.MOCK`, which the code above it sets/,
        },
      'conditional statement that holds other code': {
        code: formatResult(`
          require('x');

          if (process.env.MOCK) {
            setup();
            jest.mock('a');
          } else {
            const mockFactory = getFactory();
            jest.mock('b', () => jest.requireActual(mockFactory));
          }
        `),
        formatResult,
        snapshot: true,
      },
      'conditional statement in a conditional statement that holds other code':
        {
          code: formatResult(`
            require('x');

            if (process.env.MOCK) {
              setup();
              if (process.env.MOCK_A) jest.mock('a');
              if (process.env.MOCK_B) {
                jest.mock('b');
              }
            }
          `),
          formatResult,
          snapshot: true,
        },
      'conditional statement in a conditional statement that holds other code and a variable that it uses':
        {
          code: formatResult(`
            require('x');

            if (process.env.MOCK) {
              const useMock = setup();
              if (useMock) jest.mock('a');
            }
          `),
          error:
            /cannot be hoisted: it uses `useMock`, which is declared in the same block.\nUse `jest.doMock`/,
        },
      'conditional statement with a call that has no form that stays in place':
        {
          code: formatResult(`
            const deep = true;
            if (deep) jest.deepUnmock('a');
          `),
          error: /Move the call out of the conditional statement/,
        },
    },
    /* eslint-enable */
    titleNumbering: false,
  });
}
