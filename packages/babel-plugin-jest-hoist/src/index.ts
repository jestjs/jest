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
  LabeledStatement,
  Loop,
  MemberExpression,
  Node,
  Statement,
  StringLiteral,
  Super,
  VariableDeclaration,
  VariableDeclarator,
  WithStatement,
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

const STATEMENTS_WITH_ONE_STATEMENT_BODY = new Set<string>([
  'DoWhileStatement',
  'ForInStatement',
  'ForOfStatement',
  'ForStatement',
  'LabeledStatement',
  'WhileStatement',
  'WithStatement',
]);

function hasOneStatementBody(
  statement: Statement,
): statement is LabeledStatement | Loop | WithStatement {
  return STATEMENTS_WITH_ONE_STATEMENT_BODY.has(statement.type);
}

type BlockDeclaration = {
  // Above its declaration a `var` is `undefined`. To read another kind throws.
  isVar: boolean;
  isHoisted: boolean;
};

function getBlockDeclarations(
  block: NodePath,
  statements: Array<Statement>,
  t: typeof babelCore.types,
): Map<string, BlockDeclaration> {
  const declarations = new Map<string, BlockDeclaration>();

  for (const statement of statements) {
    const declaration =
      statement.type === 'ExportNamedDeclaration'
        ? statement.declaration
        : statement;

    if (declaration?.type === 'ClassDeclaration' && declaration.id) {
      declarations.set(declaration.id.name, {isHoisted: false, isVar: false});
    }
    if (declaration?.type !== 'VariableDeclaration') {
      continue;
    }
    for (const declarator of declaration.declarations) {
      const isHoisted =
        declaration === statement && hoistedVariables.has(declarator);
      const names = Object.keys(t.getBindingIdentifiers(declarator.id));
      for (const name of names) {
        declarations.set(name, {isHoisted, isVar: declaration.kind === 'var'});
      }
    }
  }

  // A `var` named as a parameter or a function has a value at the top.
  const functionParent = block.parentPath;
  const parameters = functionParent?.isFunction()
    ? functionParent.node.params
    : [];
  const functions = statements.filter(
    statement => statement.type === 'FunctionDeclaration',
  );
  for (const node of [...parameters, ...functions]) {
    const names = Object.keys(t.getBindingIdentifiers(node));
    for (const name of names) {
      declarations.delete(name);
    }
  }

  return declarations;
}

function throwsOnUndefined(parent: Node, key: string): boolean {
  if (parent.type === 'MemberExpression') {
    return key === 'object';
  }
  if (parent.type === 'CallExpression' || parent.type === 'NewExpression') {
    return key === 'callee';
  }
  return parent.type === 'ForOfStatement' && key === 'right';
}

function getChildren(node: Node, key: string): Array<Node> {
  const child = node[key as keyof Node] as unknown as
    Node | Array<Node | null> | null | undefined;
  const children = Array.isArray(child) ? child : [child];
  return children.filter(childNode => childNode != null);
}

const KEYS_THAT_ALWAYS_RUN = new Map<string, Array<string>>([
  ['ConditionalExpression', ['test']],
  ['DoWhileStatement', ['body', 'test']],
  ['ForInStatement', ['left', 'right']],
  ['ForOfStatement', ['left', 'right']],
  ['ForStatement', ['init', 'test']],
  ['IfStatement', ['test']],
  ['LogicalExpression', ['left']],
  ['OptionalCallExpression', ['callee']],
  ['OptionalMemberExpression', ['object']],
  ['WhileStatement', ['test']],
]);
const LOGICAL_ASSIGNMENT_OPERATORS = new Set(['||=', '&&=', '??=']);

// The children that run every time the node runs, such as the test of an `if`
// but not its branches.
function getKeysThatAlwaysRun(
  node: Node,
  t: typeof babelCore.types,
): Array<string> {
  if (
    node.type === 'AssignmentExpression' &&
    LOGICAL_ASSIGNMENT_OPERATORS.has(node.operator)
  ) {
    return ['left'];
  }
  return KEYS_THAT_ALWAYS_RUN.get(node.type) ?? t.VISITOR_KEYS[node.type] ?? [];
}

const CALLS = new Set<string>([
  'CallExpression',
  'NewExpression',
  'OptionalCallExpression',
  'TaggedTemplateExpression',
]);

function getNamesThatNodeSets(
  node: Node,
  t: typeof babelCore.types,
): Array<string> {
  if (node.type === 'AssignmentExpression') {
    return Object.keys(t.getBindingIdentifiers(node.left));
  }
  if (node.type === 'UpdateExpression' && node.argument.type === 'Identifier') {
    return [node.argument.name];
  }
  return [];
}

// Removes the `var`s that can have a value after the node ran: those that it
// sets on any path, and all of them if it calls a function.
function forgetVariablesThatNodeCanSet(
  node: Node,
  declarations: Map<string, BlockDeclaration>,
  t: typeof babelCore.types,
): void {
  t.traverseFast(node, child => {
    const isCall = CALLS.has(child.type);
    const namesThatChildSets = getNamesThatNodeSets(child, t);
    for (const [name, declaration] of declarations) {
      if (declaration.isVar && (isCall || namesThatChildSets.includes(name))) {
        declarations.delete(name);
      }
    }
  });
}

// Code within a function is not checked, since it can run at any time.
// Removes from `declarations` the variables that the node can set.
function readThrowsAtTopOfBlock(
  node: Node,
  parent: Node,
  key: string,
  declarations: Map<string, BlockDeclaration>,
  t: typeof babelCore.types,
): boolean {
  if (t.isFunction(node)) {
    return false;
  }
  if (node.type === 'Identifier') {
    const declaration = declarations.get(node.name);
    if (
      !declaration ||
      declaration.isHoisted ||
      !t.isReferenced(node, parent)
    ) {
      return false;
    }
    return !declaration.isVar || throwsOnUndefined(parent, key);
  }

  const throws = getKeysThatAlwaysRun(node, t).some(childKey =>
    getChildren(node, childKey).some(child =>
      readThrowsAtTopOfBlock(child, node, childKey, declarations, t),
    ),
  );
  if (throws) {
    return true;
  }

  // To set a `let`, a `const` or a class above its declaration throws too.
  const setsVariableAboveItsDeclaration = getNamesThatNodeSets(node, t).some(
    name => {
      const declaration = declarations.get(name);
      return declaration && !declaration.isVar && !declaration.isHoisted;
    },
  );
  if (setsVariableAboveItsDeclaration) {
    return true;
  }

  forgetVariablesThatNodeCanSet(node, declarations, t);
  return false;
}

// The variables of a loop hide those of the block.
function getOwnVariables(statement: Statement): VariableDeclaration | null {
  let variables: Node | null | undefined;
  if (statement.type === 'ForStatement') {
    variables = statement.init;
  } else if (
    statement.type === 'ForInStatement' ||
    statement.type === 'ForOfStatement'
  ) {
    variables = statement.left;
  }
  return variables?.type === 'VariableDeclaration' ? variables : null;
}

// A statement without a block moves as a whole. This checks what always runs
// outside of the statements it ends in, such as the test of an `if`.
function throwsAtTopOfBlock(
  statement: Statement,
  declarations: Map<string, BlockDeclaration>,
  t: typeof babelCore.types,
): boolean {
  if (statement.type !== 'IfStatement' && !hasOneStatementBody(statement)) {
    return false;
  }

  const visibleDeclarations = new Map(declarations);
  const ownVariables = getOwnVariables(statement);
  if (ownVariables) {
    const names = Object.keys(t.getBindingIdentifiers(ownVariables));
    for (const name of names) {
      visibleDeclarations.delete(name);
    }
  }

  return getKeysThatAlwaysRun(statement, t).some(key =>
    getChildren(statement, key).some(child => {
      if (!t.isStatement(child) || t.isVariableDeclaration(child)) {
        return readThrowsAtTopOfBlock(
          child,
          statement,
          key,
          visibleDeclarations,
          t,
        );
      }
      if (throwsAtTopOfBlock(child, visibleDeclarations, t)) {
        return true;
      }
      forgetVariablesThatNodeCanSet(child, visibleDeclarations, t);
      return false;
    }),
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
      const hoistedStatements = new Set<NodePath>();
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
        CallExpression(callExpr: NodePath<CallExpression>) {
          if (!hoistedJestGetters.has(callExpr.node)) {
            return;
          }

          // A statement without a block moves as a whole, and can hold more
          // than one call: `if (a) jest.mock('a'); else jest.unmock('a');`
          const mockStmt = callExpr.findParent(
            path =>
              hoistedStatements.has(path) ||
              (path.isStatement() && path.listKey != null),
          );

          if (
            !mockStmt?.isStatement() ||
            hoistedStatements.has(mockStmt) ||
            !mockStmt.parentPath.isBlock()
          ) {
            return;
          }
          if (
            !mockStmt.isExpressionStatement() &&
            throwsAtTopOfBlock(
              mockStmt.node,
              getBlockDeclarations(
                mockStmt.parentPath,
                mockStmt.container as Array<Statement>,
                t,
              ),
              t,
            )
          ) {
            throw mockStmt.buildCodeFrameError(
              'A statement without a block that holds a call such as `jest.mock` moves to the top of its block, above a variable that it reads.\n' +
                'Put the call in a block, such as `if (condition) { jest.mock(...) }`, to keep the statement in place.\n',
              ReferenceError,
            );
          }

          stack.at(-1)!.calls.push(mockStmt.node);
          hoistedStatements.add(mockStmt);
          mockStmt.remove();
        },
        VariableDeclarator(varDecl: NodePath<VariableDeclarator>) {
          if (!hoistedVariables.has(varDecl.node)) {
            return;
          }

          // should be assert function, but it's not. So let's cast below
          varDecl.parentPath.assertVariableDeclaration();

          const {kind, declarations} = varDecl.parent as VariableDeclaration;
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
