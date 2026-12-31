/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type * as babelCore from '@babel/core';
import type {PluginObj} from '@babel/core';
import type {Binding, NodePath} from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  Identifier,
  ImportDeclaration,
  MemberExpression,
  Node,
  Statement,
  StringLiteral,
  Super,
  TSAsExpression,
  VariableDeclaration,
  VariableDeclarator,
} from '@babel/types';

const JEST_GLOBAL_NAME = 'jest';
const JEST_GLOBALS_MODULE_NAME = '@jest/globals';
const JEST_GLOBALS_MODULE_JEST_EXPORT_NAME = 'jest';

const hoistedVariables = new WeakSet<VariableDeclarator>();
const hoistedJestGetters = new WeakSet<CallExpression>();
const hoistedJestExpressions = new WeakSet<Expression>();

// We allow `jest`, `expect`, `require`, all default Node.js globals and all
// ES2015 built-ins to be used inside of a `jest.mock` factory.
// We also allow variables prefixed with `mock` as an escape-hatch.
const ALLOWED_IDENTIFIERS = new Set<string>(
  [
    'Array',
    'ArrayBuffer',
    'Boolean',
    'BigInt',
    'DataView',
    'Date',
    'Error',
    'EvalError',
    'Float32Array',
    'Float64Array',
    'Function',
    'Generator',
    'GeneratorFunction',
    'Infinity',
    'Int16Array',
    'Int32Array',
    'Int8Array',
    'InternalError',
    'Intl',
    'JSON',
    'Map',
    'Math',
    'NaN',
    'Number',
    'Object',
    'Promise',
    'Proxy',
    'RangeError',
    'ReferenceError',
    'Reflect',
    'RegExp',
    'Set',
    'String',
    'Symbol',
    'SyntaxError',
    'TypeError',
    'URIError',
    'Uint16Array',
    'Uint32Array',
    'Uint8Array',
    'Uint8ClampedArray',
    'WeakMap',
    'WeakSet',
    'arguments',
    'console',
    'expect',
    'isNaN',
    'jest',
    'parseFloat',
    'parseInt',
    'exports',
    'require',
    'module',
    '__filename',
    '__dirname',
    'undefined',
    ...Object.getOwnPropertyNames(globalThis),
  ].sort(),
);

const IDVisitor = {
  ReferencedIdentifier(
    path: NodePath<Identifier>,
    {ids}: {ids: Set<NodePath<Identifier>>},
  ) {
    ids.add(path);
  },
  denylist: [
    'TypeAnnotation',
    'TSTypeAnnotation',
    'TSTypeQuery',
    'TSTypeReference',
  ],
};

// A variable moves to the top of its `switch` case, where the code of another
// case can't read it.
function isInAnotherSwitchCase(declarator: NodePath, user: NodePath): boolean {
  const switchCase = declarator.parentPath?.parentPath;
  return (
    switchCase?.isSwitchCase() === true &&
    !user.findParent(path => path.node === switchCase.node)
  );
}

// A constant outside of a `switch` moves above it, where a variable of one
// of its cases has no value yet.
function assertIsNotVariableOfSwitch(
  binding: Binding | undefined,
  user: NodePath<Identifier>,
): void {
  const switchCase = binding?.path.parentPath?.parentPath;
  if (
    !switchCase?.isSwitchCase() ||
    user.findParent(path => path.node === switchCase.parent)
  ) {
    return;
  }
  throw user.buildCodeFrameError(
    'A constant that the module factory of `jest.mock()` uses reads ' +
      `\`${user.node.name}\`, which is declared in a \`switch\` case.\n` +
      'The constant is hoisted above the `switch`, where ' +
      `\`${user.node.name}\` has no value yet.\n` +
      `Declare \`${user.node.name}\` outside of the \`switch\`, or use ` +
      '`jest.doMock`, which is not hoisted.\n',
    ReferenceError,
  );
}

const ReferenceOutsideFunctionsVisitor = {
  ...IDVisitor,
  Function(path: NodePath) {
    path.skip();
  },
};

function getReferencesOutsideFunctions(
  expression: NodePath<Expression>,
): Array<NodePath<Identifier>> {
  if (expression.isFunction()) {
    return [];
  }
  if (expression.isIdentifier()) {
    return [expression];
  }
  const ids = new Set<NodePath<Identifier>>();
  // @ts-expect-error: ReferencedIdentifier and denylist are not known on visitors
  expression.traverse(ReferenceOutsideFunctionsVisitor, {ids});
  return [...ids];
}

const TYPE_ONLY_WRAPPERS = new Set<string>([
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TypeCastExpression',
]);

function withoutTypeOnlyWrappers(expression: Expression): Expression {
  let current = expression;
  while (TYPE_ONLY_WRAPPERS.has(current.type)) {
    current = (current as TSAsExpression).expression;
  }
  return current;
}

function isConstant(binding: Binding): boolean {
  const init = binding.path.get('init');
  return (
    !Array.isArray(init) &&
    init.isExpression() &&
    binding.constant &&
    binding.scope.isPure(withoutTypeOnlyWrappers(init.node), true)
  );
}

// Collects a variable that a constant reads, and all that it reads in turn.
// Returns `false` if one of them has no value at the top of the block, such as
// a class or an import, so that none of them moves.
function collectDependencies(
  binding: Binding,
  collected: Set<VariableDeclarator>,
): boolean {
  const declarator = binding.path;
  if (!declarator.isVariableDeclarator()) {
    return (
      binding.kind === 'hoisted' ||
      binding.kind === 'param' ||
      declarator.isCatchClause()
    );
  }
  if (hoistedVariables.has(declarator.node) || collected.has(declarator.node)) {
    return true;
  }
  if (!isConstant(binding)) {
    return false;
  }
  collected.add(declarator.node);

  const init = declarator.get('init') as NodePath<Expression>;
  return getReferencesOutsideFunctions(init).every(id => {
    const dependency = binding.scope.bindings[id.node.name];
    assertIsNotVariableOfSwitch(dependency, id);
    return !dependency || collectDependencies(dependency, collected);
  });
}

// Marks a constant for a move to the top of its block, and with it the
// variables of its scope that its value reads.
function hoistVariable(binding: Binding): boolean {
  const declarator = binding.path;
  if (!declarator.isVariableDeclarator()) {
    return false;
  }
  if (hoistedVariables.has(declarator.node)) {
    return true;
  }
  if (!isConstant(binding)) {
    return false;
  }
  hoistedVariables.add(declarator.node);

  const init = declarator.get('init') as NodePath<Expression>;
  for (const id of getReferencesOutsideFunctions(init)) {
    const dependency = binding.scope.bindings[id.node.name];
    assertIsNotVariableOfSwitch(dependency, id);
    const collected = new Set<VariableDeclarator>();
    if (dependency && collectDependencies(dependency, collected)) {
      for (const node of collected) {
        hoistedVariables.add(node);
      }
    }
  }
  return true;
}

const FUNCTIONS = Object.create(null) as Record<
  string,
  <T extends Node>(args: Array<NodePath<T>>) => boolean
>;

FUNCTIONS.mock = args => {
  if (args.length === 1) {
    return args[0].isStringLiteral() || args[0].isLiteral();
  }
  if (args.length === 2 || args.length === 3) {
    const moduleFactory = args[1];

    if (!moduleFactory.isFunction()) {
      throw moduleFactory.buildCodeFrameError(
        'The second argument of `jest.mock` must be an inline function.\n',
        TypeError,
      );
    }

    const ids = new Set<NodePath<Identifier>>();
    const parentScope = moduleFactory.parentPath.scope;
    // @ts-expect-error: ReferencedIdentifier and denylist are not known on visitors
    moduleFactory.traverse(IDVisitor, {ids});
    for (const id of ids) {
      const {name} = id.node;
      let found = false;
      let scope = id.scope;

      while (scope !== parentScope) {
        if (scope.bindings[name] != null) {
          found = true;
          break;
        }

        scope = scope.parent;
      }

      if (found) {
        continue;
      }

      let isAllowedIdentifier =
        (scope.hasGlobal(name) && ALLOWED_IDENTIFIERS.has(name)) ||
        /^mock/i.test(name) ||
        // Allow istanbul's coverage variable to pass.
        /^(?:__)?cov/.test(name);

      if (!isAllowedIdentifier) {
        const ownBinding = scope.bindings[name];
        const binding =
          ownBinding && isInAnotherSwitchCase(ownBinding.path, id)
            ? undefined
            : ownBinding;

        if (binding?.path.isVariableDeclarator()) {
          isAllowedIdentifier = hoistVariable(binding);
        } else if (binding?.path.isImportSpecifier()) {
          const importDecl = binding.path
            .parentPath as NodePath<ImportDeclaration>;
          const imported = binding.path.get('imported');
          if (
            importDecl.node.source.value === JEST_GLOBALS_MODULE_NAME &&
            (imported.isIdentifier()
              ? imported.node.name
              : (imported.node as StringLiteral).value) ===
              JEST_GLOBALS_MODULE_JEST_EXPORT_NAME
          ) {
            isAllowedIdentifier = true;
            // Imports are already hoisted, so we don't need to add it
            // to hoistedVariables.
          }
        }
      }

      if (!isAllowedIdentifier) {
        throw id.buildCodeFrameError(
          'The module factory of `jest.mock()` is not allowed to ' +
            'reference any out-of-scope variables.\n' +
            `Invalid variable access: ${name}\n` +
            `Allowed objects: ${[...ALLOWED_IDENTIFIERS].join(', ')}.\n` +
            'Note: This is a precaution to guard against uninitialized mock ' +
            'variables. If it is ensured that the mock is required lazily, ' +
            'variable names prefixed with `mock` (case insensitive) are permitted.\n',
          ReferenceError,
        );
      }
    }

    return true;
  }
  return false;
};

FUNCTIONS.unmock = args => args.length === 1 && args[0].isStringLiteral();
FUNCTIONS.deepUnmock = args => args.length === 1 && args[0].isStringLiteral();
FUNCTIONS.disableAutomock = FUNCTIONS.enableAutomock = args =>
  args.length === 0;

const isJestObject = (
  expression: NodePath<Expression | Super>,
): expression is NodePath<Identifier | MemberExpression> => {
  // global
  if (
    expression.isIdentifier() &&
    expression.node.name === JEST_GLOBAL_NAME &&
    !expression.scope.hasBinding(JEST_GLOBAL_NAME)
  ) {
    return true;
  }
  // import { jest } from '@jest/globals'
  if (
    expression.referencesImport(
      JEST_GLOBALS_MODULE_NAME,
      JEST_GLOBALS_MODULE_JEST_EXPORT_NAME,
    )
  ) {
    return true;
  }
  // import * as JestGlobals from '@jest/globals'
  if (
    expression.isMemberExpression() &&
    !expression.node.computed &&
    expression
      .get<'object'>('object')
      .referencesImport(JEST_GLOBALS_MODULE_NAME, '*') &&
    expression.node.property.type === 'Identifier' &&
    expression.node.property.name === JEST_GLOBALS_MODULE_JEST_EXPORT_NAME
  ) {
    return true;
  }

  return false;
};

type JestObjInfo = {
  hoist: boolean;
  path: NodePath<Expression>;
};

const extractJestObjExprIfHoistable = (expr: NodePath): JestObjInfo | null => {
  if (!expr.isCallExpression()) {
    return null;
  }

  const callee = expr.get<'callee'>('callee');

  if (!callee.isMemberExpression() || callee.node.computed) {
    return null;
  }

  const args = expr.get<'arguments'>('arguments');
  const object = callee.get<'object'>('object');
  const property = callee.get<'property'>('property') as NodePath<Identifier>;
  const propertyName = property.node.name;

  const jestObjExpr = isJestObject(object)
    ? object
    : // The Jest object could be returned from another call since the functions are all chainable.
      extractJestObjExprIfHoistable(object)?.path;
  if (!jestObjExpr) {
    return null;
  }

  // Important: Call the function check last
  // It might throw an error to display to the user,
  // which should only happen if we're already sure it's a call on the Jest object.
  const functionIsHoistable = FUNCTIONS[propertyName]?.(args) ?? false;
  let functionHasHoistableScope = functionIsHoistable;
  for (
    let path: NodePath<Node> | null = expr;
    path && !functionHasHoistableScope;
    path = path.parentPath
  ) {
    functionHasHoistableScope = hoistedJestExpressions.has(
      // @ts-expect-error: it's ok if path.node is not an Expression, .has will
      // just return false.
      path.node,
    );
  }

  if (functionHasHoistableScope) {
    hoistedJestExpressions.add(expr.node);
    return {
      hoist: functionIsHoistable,
      path: jestObjExpr,
    };
  }

  return null;
};

// A mock factory runs later, so what it reads does not count.
function readsValueOutsideOfFunctions(
  statement: NodePath,
  getterIdentifier: Identifier | undefined,
): boolean {
  let readsValue = false;
  function stop(path: NodePath) {
    readsValue = true;
    path.stop();
  }
  statement.traverse({
    Function(path) {
      const isFactory =
        path.listKey === 'arguments' &&
        path.key === 1 &&
        path.parentPath.isCallExpression() &&
        path.parentPath.get('callee').isMemberExpression();
      if (isFactory) {
        path.skip();
      }
    },
    Identifier(path) {
      if (path.isReferencedIdentifier() && path.node !== getterIdentifier) {
        stop(path);
      }
    },
    Super: stop,
    ThisExpression: stop,
  });
  return readsValue;
}

const IMPORTS_AND_EXPORTS = new Set<string>([
  'ExportAllDeclaration',
  'ExportDefaultDeclaration',
  'ExportNamedDeclaration',
  'ImportDeclaration',
]);

function isImportOrExport(statement: Statement): boolean {
  return IMPORTS_AND_EXPORTS.has(statement.type);
}

// Another plugin can wrap the value in assignments, as the CommonJS transform
// does for an export: `const a = exports.a = 1`. Those stay in place.
function takeAssignments(
  declarator: VariableDeclarator,
  t: typeof babelCore.types,
): Array<Statement> {
  const {id, init} = declarator;
  if (id.type !== 'Identifier' || init?.type !== 'AssignmentExpression') {
    return [];
  }
  let innermost = init;
  while (innermost.right.type === 'AssignmentExpression') {
    innermost = innermost.right;
  }
  declarator.init = innermost.right;
  innermost.right = t.identifier(id.name);
  return [t.expressionStatement(init)];
}

/* eslint-disable sort-keys */
export default function jestHoist(babel: typeof babelCore): PluginObj<{
  declareJestObjGetterIdentifier: () => Identifier;
  jestObjGetterIdentifier?: Identifier;
}> {
  const {template, types: t} = babel;

  const createJestObjectGetter = template.statement`
    function GETTER_NAME() {
      const { JEST_GLOBALS_MODULE_JEST_EXPORT_NAME } = require("JEST_GLOBALS_MODULE_NAME");
      GETTER_NAME = () => JEST_GLOBALS_MODULE_JEST_EXPORT_NAME;
      return JEST_GLOBALS_MODULE_JEST_EXPORT_NAME;
    }
  `;

  return {
    pre({path: program}) {
      this.declareJestObjGetterIdentifier = () => {
        if (this.jestObjGetterIdentifier) {
          return this.jestObjGetterIdentifier;
        }

        this.jestObjGetterIdentifier =
          program.scope.generateUidIdentifier('getJestObj');

        program.unshiftContainer('body', [
          createJestObjectGetter({
            GETTER_NAME: this.jestObjGetterIdentifier.name,
            JEST_GLOBALS_MODULE_JEST_EXPORT_NAME,
            JEST_GLOBALS_MODULE_NAME,
          }),
        ]);

        return this.jestObjGetterIdentifier;
      };
    },
    visitor: {
      ExpressionStatement(exprStmt) {
        const jestObjInfo = extractJestObjExprIfHoistable(
          exprStmt.get('expression'),
        );
        if (!jestObjInfo) {
          return;
        }

        const jestCallExpr = t.callExpression(
          this.declareJestObjGetterIdentifier(),
          [],
        );
        jestObjInfo.path.replaceWith(jestCallExpr);
        if (jestObjInfo.hoist) {
          hoistedJestGetters.add(jestCallExpr);
        }
      },
    },
    // in `post` to make sure we come after an import transform and can unshift above the `require`s
    post({path: program}) {
      type Item = {calls: Array<Statement>; vars: Array<Statement>};

      const stack: Array<Item> = [{calls: [], vars: []}];
      const getterIdentifier = this.jestObjGetterIdentifier;
      program.traverse({
        BlockStatement: {
          enter() {
            stack.push({calls: [], vars: []});
          },
          exit(path) {
            const item = stack.pop()!;
            path.node.body.unshift(...item.vars, ...item.calls);
          },
        },
        StaticBlock: {
          enter() {
            stack.push({calls: [], vars: []});
          },
          exit(path) {
            const item = stack.pop()!;
            path.node.body.unshift(...item.vars, ...item.calls);
          },
        },
        // A call stays in place in a `case`, and its variables stay above it.
        SwitchCase: {
          enter() {
            stack.push({calls: [], vars: []});
          },
          exit(path) {
            const item = stack.pop()!;
            path.node.consequent.unshift(...item.vars);
          },
        },
        CallExpression(callExpr: NodePath<CallExpression>) {
          if (!hoistedJestGetters.has(callExpr.node)) {
            return;
          }

          const mockStmt = callExpr.getStatementParent();

          const parent = mockStmt?.parentPath;
          // For a braceless `if`/`loop` body, `getStatementParent()` returns
          // the enclosing control-flow statement, whose parent is a block.
          // Hoisting that statement would evaluate its condition before the
          // declarations it depends on, so only hoist a plain expression
          // statement that sits directly in a block or a class static block.
          if (
            !parent ||
            !mockStmt?.isExpressionStatement() ||
            !(parent.isBlock() || parent.isStaticBlock())
          ) {
            return;
          }

          // A call such as `jest.mock(file, () => 1)` reads what the code
          // above it sets.
          if (
            !parent.isBlock() &&
            readsValueOutsideOfFunctions(mockStmt, getterIdentifier)
          ) {
            return;
          }

          stack.at(-1)!.calls.push(mockStmt.node);
          mockStmt.remove();
        },
        VariableDeclarator(varDecl: NodePath<VariableDeclarator>) {
          const declarationPath = varDecl.parentPath;
          // A declaration that moved as a whole took its other variables along.
          if (
            !hoistedVariables.has(varDecl.node) ||
            declarationPath.removed ||
            declarationPath.parentPath?.removed
          ) {
            return;
          }

          // should be assert function, but it's not. So let's cast below
          varDecl.parentPath.assertVariableDeclaration();

          const declaration = varDecl.parent as VariableDeclaration;
          const exportPath = varDecl.parentPath.parentPath;
          const isExported = exportPath?.isExportNamedDeclaration() === true;
          const {vars} = stack.at(-1)!;

          const movesAsAWhole = declaration.declarations.every(declarator =>
            hoistedVariables.has(declarator),
          );
          if (movesAsAWhole) {
            const statement = isExported ? exportPath : varDecl.parentPath;
            const {node} = statement;
            const endLine = node.loc?.end.line;
            const nextStatement = statement.getNextSibling().node;
            // A comment on a line below, or in front of a statement on the
            // same line, belongs to what follows. `remove` leaves it there.
            const ownsComment =
              endLine != null && nextStatement?.loc?.start.line !== endLine;
            const ownComments = node.trailingComments?.filter(
              comment => ownsComment && comment.loc?.start.line === endLine,
            );
            node.trailingComments = node.trailingComments?.filter(
              comment => !ownComments!.includes(comment),
            );
            const assignments = declaration.declarations.flatMap(declarator =>
              takeAssignments(declarator, t),
            );
            if (assignments.length > 0) {
              statement.insertBefore(assignments);
            }
            statement.remove();
            node.trailingComments = ownComments;
            vars.push(node);
            return;
          }

          const declarator = varDecl.node;
          const assignments = takeAssignments(declarator, t);
          if (assignments.length > 0) {
            varDecl.parentPath.insertAfter(assignments);
          }
          varDecl.remove();
          const moved = t.variableDeclaration(declaration.kind, [declarator]);
          vars.push(isExported ? t.exportNamedDeclaration(moved) : moved);
        },
      });
      const item = stack.pop()!;
      program.node.body.unshift(...item.vars, ...item.calls);

      const getterName = this.jestObjGetterIdentifier?.name;
      // An ES module has no `require`, and its imports run before its code.
      if (getterName == null || !program.node.body.some(isImportOrExport)) {
        return;
      }
      const jestImportName = program.scope.generateUidIdentifier(
        JEST_GLOBALS_MODULE_JEST_EXPORT_NAME,
      );
      const getterIndex = program.node.body.findIndex(
        statement =>
          statement.type === 'FunctionDeclaration' &&
          statement.id?.name === getterName,
      );
      program.node.body[getterIndex] = t.functionDeclaration(
        t.identifier(getterName),
        [],
        t.blockStatement([t.returnStatement(t.cloneNode(jestImportName))]),
      );
      program.node.body.unshift(
        t.importDeclaration(
          [
            t.importSpecifier(
              jestImportName,
              t.identifier(JEST_GLOBALS_MODULE_JEST_EXPORT_NAME),
            ),
          ],
          t.stringLiteral(JEST_GLOBALS_MODULE_NAME),
        ),
      );
    },
  };
}
/* eslint-enable */
