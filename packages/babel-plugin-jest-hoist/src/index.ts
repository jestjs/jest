/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type * as babelCore from '@babel/core';
import type {PluginObj} from '@babel/core';
import type {NodePath} from '@babel/traverse';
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
  VariableDeclaration,
  VariableDeclarator,
} from '@babel/types';

const JEST_GLOBAL_NAME = 'jest';
const JEST_GLOBALS_MODULE_NAME = '@jest/globals';
const JEST_GLOBALS_MODULE_JEST_EXPORT_NAME = 'jest';

const hoistedVariables = new WeakSet<VariableDeclarator>();
const hoistedJestGetters = new WeakSet<CallExpression>();
const hoistedJestExpressions = new WeakSet<Expression>();
const hoistedStatements = new WeakSet<Node>();
// Getters of the calls that the source has in a conditional statement.
const conditionalJestGetters = new WeakSet<Node>();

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
        const binding = scope.bindings[name];

        if (binding?.path.isVariableDeclarator()) {
          const {node} = binding.path;
          const initNode = node.init;

          if (initNode && binding.constant && scope.isPure(initNode, true)) {
            hoistedVariables.add(node);
            isAllowedIdentifier = true;
          }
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

const CONDITIONAL_STATEMENTS = new Set<string>([
  'DoWhileStatement',
  'ForInStatement',
  'ForOfStatement',
  'ForStatement',
  'IfStatement',
  'SwitchStatement',
  'WhileStatement',
  'WithStatement',
]);
const STATEMENTS_THAT_CAN_MOVE = new Set<string>([
  'BreakStatement',
  'ContinueStatement',
  'EmptyStatement',
]);
const BODY_KEYS = ['body', 'consequent', 'alternate', 'cases'];
const NOT_HOISTED_FUNCTIONS: Record<string, string | undefined> = {
  disableAutomock: 'autoMockOff',
  enableAutomock: 'autoMockOn',
  mock: 'doMock',
  unmock: 'dontMock',
};

function getChildren(node: Node, key: string): Array<Node> {
  const child = node[key as keyof Node] as unknown as
    Node | Array<Node | null> | null | undefined;
  const children = Array.isArray(child) ? child : [child];
  return children.filter(childNode => childNode != null);
}

const PARTS_OF_A_CONDITIONAL_STATEMENT = new Set<string>([
  'BlockStatement',
  'LabeledStatement',
  'SwitchCase',
]);

function isConditional(node: Node): boolean {
  return node.type === 'LabeledStatement'
    ? isConditional(node.body)
    : CONDITIONAL_STATEMENTS.has(node.type);
}

function findConditionalAncestor(statement: NodePath): Node | undefined {
  for (let path = statement.parentPath; path; path = path.parentPath) {
    if (CONDITIONAL_STATEMENTS.has(path.node.type)) {
      return path.node;
    }
    if (!PARTS_OF_A_CONDITIONAL_STATEMENT.has(path.node.type)) {
      return undefined;
    }
  }
  return undefined;
}

// A mock factory runs when the module is first required. Any other function
// in the statement can run with it, such as `if ((() => useMock)())`.
function isMockFactory(
  node: Node,
  parent: Node | null,
  t: typeof babelCore.types,
): boolean {
  return (
    t.isFunction(node) &&
    parent?.type === 'CallExpression' &&
    hoistedJestExpressions.has(parent)
  );
}

function isFunction(
  node: Node,
  _parent: Node | null,
  t: typeof babelCore.types,
): boolean {
  return t.isFunction(node);
}

type NodeTest = (
  node: Node,
  parent: Node | null,
  t: typeof babelCore.types,
) => boolean;

function findNode(
  node: Node,
  parent: Node | null,
  t: typeof babelCore.types,
  matches: NodeTest,
  isSkipped: NodeTest,
): Node | undefined {
  if (isSkipped(node, parent, t)) {
    return undefined;
  }
  if (matches(node, parent, t)) {
    return node;
  }
  const keys = t.VISITOR_KEYS[node.type] ?? [];
  for (const key of keys) {
    const children = getChildren(node, key);
    for (const child of children) {
      const found = findNode(child, node, t, matches, isSkipped);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

// A function that the source has in a conditional statement is not a part of
// that statement, so a call of the statement is never within a function.
function findConditionalHoistedCall(
  statement: Node,
  t: typeof babelCore.types,
): Node | undefined {
  return findNode(statement, null, t, isConditionalHoistedCall, isFunction);
}

function isConditionalHoistedCall(node: Node): boolean {
  return (
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    conditionalJestGetters.has(node.callee.object)
  );
}

function holdsOnlyHoistedCalls(node: Node): boolean {
  if (hoistedStatements.has(node) || STATEMENTS_THAT_CAN_MOVE.has(node.type)) {
    return true;
  }
  if (node.type === 'VariableDeclaration') {
    return node.declarations.every(declarator =>
      hoistedVariables.has(declarator),
    );
  }
  const hasBody =
    PARTS_OF_A_CONDITIONAL_STATEMENT.has(node.type) ||
    CONDITIONAL_STATEMENTS.has(node.type);
  return (
    hasBody &&
    BODY_KEYS.every(key => getChildren(node, key).every(holdsOnlyHoistedCalls))
  );
}

function getDeclaredNames(
  statement: Node,
  t: typeof babelCore.types,
): Array<string> {
  const declaration =
    statement.type === 'ExportNamedDeclaration' && statement.declaration
      ? statement.declaration
      : statement;
  if (declaration.type === 'VariableDeclaration') {
    return declaration.declarations
      .filter(declarator => !hoistedVariables.has(declarator))
      .flatMap(declarator => Object.keys(t.getBindingIdentifiers(declarator)));
  }
  if (declaration.type === 'TSEnumDeclaration') {
    return [declaration.id.name];
  }
  // An `import` that is still in the output runs before the code of its file.
  if (declaration.type === 'ImportDeclaration') {
    return [];
  }
  return Object.keys(t.getBindingIdentifiers(declaration));
}

function setsVariable(parent: Node | null, node: Node): boolean {
  return (
    (parent?.type === 'AssignmentExpression' && parent.left === node) ||
    (parent?.type === 'UpdateExpression' && parent.argument === node)
  );
}

// At the top of its block a statement runs above every statement next to it.
// Returns the name of a variable that it uses and that one of those declares.
function findUseOfSiblingVariable(
  statement: NodePath,
  getterName: string,
  t: typeof babelCore.types,
): string | undefined {
  const siblings = statement.container as Array<Node>;
  const names = new Set(
    siblings
      .filter(sibling => sibling !== statement.node)
      .flatMap(sibling => getDeclaredNames(sibling, t)),
  );
  names.delete(getterName);
  function declareOwnVariables(node: Node): boolean {
    if (node.type === 'VariableDeclaration') {
      const ownNames = Object.keys(t.getBindingIdentifiers(node));
      for (const name of ownNames) {
        names.delete(name);
      }
    }
    return false;
  }
  findNode(statement.node, null, t, declareOwnVariables, isFunction);

  let use: string | undefined;
  function usesSiblingVariable(node: Node, parent: Node | null): boolean {
    if (
      parent == null ||
      node.type !== 'Identifier' ||
      !names.has(node.name) ||
      !(t.isReferenced(node, parent) || setsVariable(parent, node))
    ) {
      return false;
    }
    // Another plugin turns an imported `useMock` into `_config.useMock`.
    const isObjectOfProperty =
      parent.type === 'MemberExpression' &&
      parent.object === node &&
      parent.property.type === 'Identifier' &&
      !parent.computed;
    use = isObjectOfProperty
      ? `${node.name}.${(parent.property as Identifier).name}`
      : node.name;
    return true;
  }
  findNode(statement.node, null, t, usesSiblingVariable, isMockFactory);
  return use;
}

function createNotHoistableMessage(
  statement: Node,
  reason: string,
  t: typeof babelCore.types,
): string {
  const call = findConditionalHoistedCall(statement, t);
  const property =
    call?.type === 'CallExpression' &&
    call.callee.type === 'MemberExpression' &&
    call.callee.property.type === 'Identifier'
      ? call.callee.property.name
      : 'mock';
  const notHoisted = NOT_HOISTED_FUNCTIONS[property];
  return (
    `\`jest.${property}\` in a conditional statement is hoisted together with that statement. ` +
    `This statement cannot be hoisted: ${reason}.\n${
      notHoisted
        ? `Use \`jest.${notHoisted}\`, which is not hoisted, to keep the call in place.\n`
        : 'Move the call out of the conditional statement.\n'
    }`
  );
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
        if (!jestObjInfo.hoist) {
          return;
        }

        hoistedJestGetters.add(jestCallExpr);
        hoistedStatements.add(exprStmt.node);
        // A statement that another plugin made has no location.
        if (findConditionalAncestor(exprStmt)?.loc != null) {
          conditionalJestGetters.add(jestCallExpr);
        }
      },
    },
    // in `post` to make sure we come after an import transform and can unshift above the `require`s
    post({path: program}) {
      type Item = {calls: Array<Statement>; vars: Array<Statement>};

      const stack: Array<Item> = [{calls: [], vars: []}];
      const getterName = this.jestObjGetterIdentifier?.name;
      const movingStatements = new Set<Node>();
      program.traverse({
        'DoWhileStatement|ForInStatement|ForOfStatement|ForStatement|IfStatement|LabeledStatement|SwitchStatement|WhileStatement|WithStatement':
          {
            enter(statement: NodePath) {
              if (
                getterName == null ||
                !statement.parentPath?.isBlock() ||
                !isConditional(statement.node) ||
                findConditionalAncestor(statement) ||
                !findConditionalHoistedCall(statement.node, t)
              ) {
                return;
              }
              if (!holdsOnlyHoistedCalls(statement.node)) {
                throw statement.buildCodeFrameError(
                  createNotHoistableMessage(
                    statement.node,
                    'it holds other code than hoisted calls',
                    t,
                  ),
                  ReferenceError,
                );
              }
              const name = findUseOfSiblingVariable(statement, getterName, t);
              if (name != null) {
                throw statement.buildCodeFrameError(
                  createNotHoistableMessage(
                    statement.node,
                    `it uses \`${name}\`, which is declared in the same block`,
                    t,
                  ),
                  ReferenceError,
                );
              }
              movingStatements.add(statement.node);
            },
            exit(statement: NodePath) {
              if (!movingStatements.has(statement.node)) {
                return;
              }
              stack.at(-1)!.calls.push(statement.node as Statement);
              statement.remove();
            },
          },
        BlockStatement: {
          enter() {
            stack.push({calls: [], vars: []});
          },
          exit(path) {
            const item = stack.pop()!;
            path.node.body.unshift(...item.vars, ...item.calls);
          },
        },
        CallExpression(callExpr: NodePath<CallExpression>) {
          if (!hoistedJestGetters.has(callExpr.node)) {
            return;
          }

          // `getStatementParent` skips the body of a label and of an `if`.
          const mockStmt = callExpr.findParent(path => path.isStatement());
          if (!mockStmt?.isExpressionStatement()) {
            return;
          }

          let statement: NodePath = mockStmt;
          while (statement.parentPath?.isLabeledStatement()) {
            statement = statement.parentPath;
          }
          // A call in a conditional statement moves with that statement.
          if (!statement.parentPath?.isBlock()) {
            return;
          }

          stack.at(-1)!.calls.push(statement.node as Statement);
          statement.remove();
        },
        VariableDeclarator(varDecl: NodePath<VariableDeclarator>) {
          if (!hoistedVariables.has(varDecl.node)) {
            return;
          }

          // should be assert function, but it's not. So let's cast below
          varDecl.parentPath.assertVariableDeclaration();

          const {kind, declarations} = varDecl.parent as VariableDeclaration;
          const assignments = takeAssignments(varDecl.node, t);
          if (assignments.length > 0) {
            varDecl.parentPath.insertAfter(assignments);
          }
          if (declarations.length === 1) {
            varDecl.parentPath.remove();
          } else {
            varDecl.remove();
          }
          stack.at(-1)!.vars.push(t.variableDeclaration(kind, [varDecl.node]));
        },
      });
      const item = stack.pop()!;
      program.node.body.unshift(...item.vars, ...item.calls);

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
