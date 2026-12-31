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
  MemberExpression,
  Node,
  OptionalMemberExpression,
  Program,
  Statement,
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
const getterIdentifiers = new WeakSet<Node>();

type JestObjectPath = NodePath<Identifier | MemberExpression>;

// What a mock factory reads from `@jest/globals`.
type JestGlobalsReferences = {
  jestObjects: Array<JestObjectPath>;
  others: Array<NodePath<Identifier>>;
};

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
  <T extends Node>(
    args: Array<NodePath<T>>,
    jestGlobalsReferences: JestGlobalsReferences,
  ) => boolean
>;

FUNCTIONS.mock = (args, jestGlobalsReferences) => {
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

    assertDoesNotAssignToJestGlobals(moduleFactory);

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

      if (found || getterIdentifiers.has(id.node)) {
        continue;
      }

      const importBinding = scope.getBinding(name);
      const importedJestObject =
        importBinding?.kind === 'module' ? findImportedJestObject(id) : null;
      if (importedJestObject) {
        assertIsNotWrittenTo(withoutWrappers(importedJestObject));
        jestGlobalsReferences.jestObjects.push(importedJestObject);
        continue;
      }
      if (isExportOfJestGlobals(importBinding)) {
        const reference = withoutWrappers(id);
        const isNamespace = importBinding!.path.isImportNamespaceSpecifier();
        const member = isNamespace ? getMemberOf(reference) : null;
        const usesDefault = member
          ? isDefaultProperty(member)
          : readsDefaultProperty(reference);
        if (isNamespace && usesDefault) {
          throw reference.buildCodeFrameError(
            `The module factory of \`jest.mock()\` cannot use \`${name}.default\`: ` +
              `\`${JEST_GLOBALS_MODULE_NAME}\` has no default export.\n`,
            ReferenceError,
          );
        }
        assertIsNotWrittenTo(withoutWrappers(member ?? id));
        jestGlobalsReferences.others.push(id);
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
          isAllowedIdentifier = hoistVariable(binding);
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

const WRAPPERS = new Set<string>([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TypeCastExpression',
]);

// `(JestGlobals as any)` for the `JestGlobals` in it.
function withoutWrappers(path: NodePath): NodePath {
  let current = path;
  while (
    current.key === 'expression' &&
    current.parentPath != null &&
    WRAPPERS.has(current.parentPath.node.type)
  ) {
    current = current.parentPath;
  }
  return current;
}

type Member = NodePath<MemberExpression | OptionalMemberExpression>;

function getMemberOf(object: NodePath): Member | null {
  if (object.key !== 'object') {
    return null;
  }
  const parent = object.parentPath;
  if (parent?.isMemberExpression() || parent?.isOptionalMemberExpression()) {
    return parent;
  }
  return null;
}

function isDefaultKey(key: Node, computed: boolean): boolean {
  if (key.type === 'StringLiteral') {
    return key.value === 'default';
  }
  if (key.type === 'TemplateLiteral') {
    return key.quasis.length === 1 && key.quasis[0].value.cooked === 'default';
  }
  return !computed && key.type === 'Identifier' && key.name === 'default';
}

function isDefaultProperty(member: Member): boolean {
  return isDefaultKey(member.node.property, member.node.computed);
}

// `const {default: value} = JestGlobals`, also as the default of a parameter
function readsDefaultProperty(namespace: NodePath): boolean {
  const parent = namespace.parentPath;
  let pattern: Node | null | undefined;
  if (parent?.isVariableDeclarator() && namespace.key === 'init') {
    pattern = parent.node.id;
  } else if (
    (parent?.isAssignmentExpression() || parent?.isAssignmentPattern()) &&
    namespace.key === 'right'
  ) {
    pattern = parent.node.left;
  }
  return (
    pattern?.type === 'ObjectPattern' &&
    pattern.properties.some(
      property =>
        property.type === 'ObjectProperty' &&
        isDefaultKey(property.key, property.computed),
    )
  );
}

// `expect = value` is not a reference, so the check of the identifiers that
// the factory reads does not see it.
function assertDoesNotAssignToJestGlobals(moduleFactory: NodePath): void {
  const bindings = Object.values(
    moduleFactory.scope.getProgramParent().bindings,
  );
  for (const binding of bindings) {
    const declaration = binding.path.parentPath;
    if (
      binding.kind !== 'module' ||
      !declaration?.isImportDeclaration() ||
      declaration.node.source.value !== JEST_GLOBALS_MODULE_NAME
    ) {
      continue;
    }
    const write = binding.constantViolations.find(violation =>
      violation.isDescendant(moduleFactory),
    );
    if (write) {
      throw write.buildCodeFrameError(
        `The module factory of \`jest.mock()\` cannot write to \`${binding.identifier.name}\`, ` +
          `which is imported from \`${JEST_GLOBALS_MODULE_NAME}\`.\n`,
        TypeError,
      );
    }
  }
}

function isWrittenTo(path: NodePath): boolean {
  const parent = path.parentPath;
  if (!parent) {
    return false;
  }
  if (
    parent.isUpdateExpression() ||
    parent.isUnaryExpression({operator: 'delete'})
  ) {
    return true;
  }
  if (parent.isAssignmentExpression() || parent.isForXStatement()) {
    return path.key === 'left';
  }
  // A target of a destructuring assignment, such as `[JestGlobals.it] = []`.
  return (
    parent.isArrayPattern() ||
    parent.isRestElement() ||
    (parent.isAssignmentPattern() && path.key === 'left') ||
    (parent.isObjectProperty() &&
      path.key === 'value' &&
      parent.parentPath.isObjectPattern())
  );
}

// An import is read-only, and the getter that replaces it returns the real
// module, so a write would change `@jest/globals` for the whole test file.
function assertIsNotWrittenTo(path: NodePath): void {
  if (isWrittenTo(path)) {
    throw path.buildCodeFrameError(
      `The module factory of \`jest.mock()\` cannot write to \`${path.getSource() || 'an import'}\`, ` +
        `which is imported from \`${JEST_GLOBALS_MODULE_NAME}\`.\n`,
      TypeError,
    );
  }
}

// `@jest/globals` has no default export.
function isExportOfJestGlobals(binding: Binding | undefined): boolean {
  const specifier = binding?.path;
  const declaration = specifier?.parentPath;
  if (
    !specifier ||
    !declaration?.isImportDeclaration() ||
    declaration.node.source.value !== JEST_GLOBALS_MODULE_NAME
  ) {
    return false;
  }
  if (specifier.isImportSpecifier()) {
    const {imported} = specifier.node;
    const importedName =
      imported.type === 'Identifier' ? imported.name : imported.value;
    return importedName !== 'default';
  }
  return specifier.isImportNamespaceSpecifier();
}

function findImportedJestObject(
  id: NodePath<Identifier>,
): JestObjectPath | null {
  const parent: NodePath = id.parentPath;
  if (parent.isMemberExpression() && isJestObject(parent)) {
    return parent;
  }
  return isJestObject(id) ? id : null;
}

// The visitor replaces the `jest` object of such a statement itself.
function isObjectOfCallStatement(jestObject: NodePath): boolean {
  let call = jestObject;
  while (
    call.key === 'object' &&
    call.parentPath?.isMemberExpression({computed: false}) &&
    call.parentPath.key === 'callee' &&
    call.parentPath.parentPath.isCallExpression()
  ) {
    call = call.parentPath.parentPath;
  }
  return (
    call !== jestObject && call.parentPath?.isExpressionStatement() === true
  );
}

type JestObjInfo = {
  hoist: boolean;
  path: NodePath<Expression>;
};

const extractJestObjExprIfHoistable = (
  expr: NodePath,
  jestGlobalsReferences: JestGlobalsReferences,
): JestObjInfo | null => {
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
      extractJestObjExprIfHoistable(object, jestGlobalsReferences)?.path;
  if (!jestObjExpr) {
    return null;
  }

  // Important: Call the function check last
  // It might throw an error to display to the user,
  // which should only happen if we're already sure it's a call on the Jest object.
  const functionIsHoistable =
    FUNCTIONS[propertyName]?.(args, jestGlobalsReferences) ?? false;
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
  declareJestGlobalsGetterIdentifier: () => Identifier;
  declareJestObjGetterIdentifier: () => Identifier;
  jestGlobalsGetterIdentifier?: Identifier;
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

  const createJestGlobalsGetter = template.statement`
    function GETTER_NAME() {
      const jestGlobals = require("JEST_GLOBALS_MODULE_NAME");
      GETTER_NAME = () => jestGlobals;
      return jestGlobals;
    }
  `;

  function createJestGlobalsReference(
    id: NodePath<Identifier>,
    getterIdentifier: Identifier,
  ): Expression {
    const jestGlobals = t.callExpression(getterIdentifier, []);
    const specifier = id.scope.getBinding(id.node.name)!.path;
    if (!specifier.isImportSpecifier()) {
      return jestGlobals;
    }

    const {imported} = specifier.node;
    const member =
      imported.type === 'Identifier'
        ? t.memberExpression(jestGlobals, t.identifier(imported.name))
        : t.memberExpression(jestGlobals, t.cloneNode(imported), true);
    // An imported function is called without a `this` value.
    return id.key === 'callee' || id.key === 'tag'
      ? t.sequenceExpression([t.numericLiteral(0), member])
      : member;
  }

  function returnFromGetter(
    program: Program,
    getterName: string,
    value: Identifier,
  ): void {
    const getterIndex = program.body.findIndex(
      statement =>
        statement.type === 'FunctionDeclaration' &&
        statement.id?.name === getterName,
    );
    program.body[getterIndex] = t.functionDeclaration(
      t.identifier(getterName),
      [],
      t.blockStatement([t.returnStatement(t.cloneNode(value))]),
    );
  }

  return {
    pre({path: program}) {
      this.declareJestGlobalsGetterIdentifier = () => {
        if (this.jestGlobalsGetterIdentifier) {
          return this.jestGlobalsGetterIdentifier;
        }

        this.jestGlobalsGetterIdentifier =
          program.scope.generateUidIdentifier('getJestGlobals');
        getterIdentifiers.add(this.jestGlobalsGetterIdentifier);

        program.unshiftContainer('body', [
          createJestGlobalsGetter({
            GETTER_NAME: this.jestGlobalsGetterIdentifier.name,
            JEST_GLOBALS_MODULE_NAME,
          }),
        ]);

        return this.jestGlobalsGetterIdentifier;
      };
      this.declareJestObjGetterIdentifier = () => {
        if (this.jestObjGetterIdentifier) {
          return this.jestObjGetterIdentifier;
        }

        this.jestObjGetterIdentifier =
          program.scope.generateUidIdentifier('getJestObj');
        getterIdentifiers.add(this.jestObjGetterIdentifier);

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
        const jestGlobalsReferences: JestGlobalsReferences = {
          jestObjects: [],
          others: [],
        };
        const jestObjInfo = extractJestObjExprIfHoistable(
          exprStmt.get('expression'),
          jestGlobalsReferences,
        );
        if (!jestObjInfo) {
          return;
        }

        const getterIdentifier = this.declareJestObjGetterIdentifier();
        // A factory can run before the code that imports `@jest/globals`.
        for (const jestObject of jestGlobalsReferences.jestObjects) {
          if (!isObjectOfCallStatement(jestObject)) {
            jestObject.replaceWith(t.callExpression(getterIdentifier, []));
          }
        }
        for (const id of jestGlobalsReferences.others) {
          id.replaceWith(
            createJestGlobalsReference(
              id,
              this.declareJestGlobalsGetterIdentifier(),
            ),
          );
        }

        const jestCallExpr = t.callExpression(getterIdentifier, []);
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

          const mockStmt = callExpr.getStatementParent();

          // For a braceless `if`/`loop` body, `getStatementParent()` returns
          // the enclosing control-flow statement, whose parent is a block.
          // Hoisting that statement would evaluate its condition before the
          // declarations it depends on, so only hoist a plain expression
          // statement that sits directly in a block.
          if (
            !mockStmt?.isExpressionStatement() ||
            !mockStmt.parentPath.isBlock()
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
      returnFromGetter(program.node, getterName, jestImportName);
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

      const jestGlobalsGetterName = this.jestGlobalsGetterIdentifier?.name;
      if (jestGlobalsGetterName == null) {
        return;
      }
      const jestGlobalsImportName =
        program.scope.generateUidIdentifier('jestGlobals');
      returnFromGetter(
        program.node,
        jestGlobalsGetterName,
        jestGlobalsImportName,
      );
      program.node.body.unshift(
        t.importDeclaration(
          [t.importNamespaceSpecifier(jestGlobalsImportName)],
          t.stringLiteral(JEST_GLOBALS_MODULE_NAME),
        ),
      );
    },
  };
}
/* eslint-enable */
