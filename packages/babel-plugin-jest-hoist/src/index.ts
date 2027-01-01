/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type * as babelCore from '@babel/core';
import type {PluginObj} from '@babel/core';
import type {Binding, NodePath, Scope} from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  ExpressionStatement,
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

type HoistedNodes = {
  // The hoisted nodes and the nodes that they are in, up to the program.
  ancestors: Set<Node>;
  count: number;
};
// By the hub of a file: the calls and variables that `post` is to move.
const hoistedNodesOfFiles = new WeakMap<object, HoistedNodes>();

function recordHoistedNode(path: NodePath): void {
  let hoistedNodes = hoistedNodesOfFiles.get(path.hub);
  if (!hoistedNodes) {
    hoistedNodes = {ancestors: new Set(), count: 0};
    hoistedNodesOfFiles.set(path.hub, hoistedNodes);
  }
  hoistedNodes.count++;
  const {ancestors} = hoistedNodes;
  for (
    let ancestor: NodePath | null = path;
    ancestor && !ancestors.has(ancestor.node);
    ancestor = ancestor.parentPath
  ) {
    ancestors.add(ancestor.node);
  }
}

// Whether every hoisted node is still below the nodes that the visitor
// recorded. Another plugin can have replaced one of them.
function canReachAllHoistedNodes(
  program: Program,
  {ancestors, count}: HoistedNodes,
  t: typeof babelCore.types,
): boolean {
  let remaining = count;

  function visit(node: Node) {
    if (
      (node.type === 'CallExpression' && hoistedJestGetters.has(node)) ||
      (node.type === 'VariableDeclarator' && hoistedVariables.has(node))
    ) {
      remaining--;
    }
    const keys = t.VISITOR_KEYS[node.type] ?? [];
    for (const key of keys) {
      const children = getChildren(node, key);
      for (const child of children) {
        if (ancestors.has(child)) {
          visit(child);
        }
      }
    }
  }
  visit(program);

  return remaining === 0;
}
const hoistedJestGetters = new WeakSet<CallExpression>();
const hoistedJestExpressions = new WeakSet<Expression>();
// The hubs of the files that have a call in `hoistedJestExpressions`.
const filesWithHoistedJestExpressions = new WeakSet<object>();
const hoistedStatements = new WeakSet<Node>();
const COVERAGE_VARIABLE = /^(?:__)?cov/;
// The function that the coverage plugin adds: `cov_1a2b3c`.
const COVERAGE_FUNCTION_PREFIX = 'cov_';
// Getters of the calls that the source has in a conditional statement.
const conditionalJestGetters = new WeakSet<Node>();
const getterIdentifiers = new WeakSet<Node>();

type JestObjectPath = NodePath<Identifier | MemberExpression>;

// What a mock factory reads from `@jest/globals`.
type JestGlobalsReferences = {
  jestObjects: Array<JestObjectPath>;
  others: Array<NodePath<Identifier>>;
};
type ImportInModuleName = {id: Identifier; path: NodePath};
const importsInModuleNames = new WeakMap<Program, Array<ImportInModuleName>>();
const statementsWithComputedModuleName = new WeakSet<Node>();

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

// What the value of a variable reads: its `init`, and the default values and
// computed keys of a destructuring pattern.
function getReferencesOfDeclarator(
  declarator: NodePath<VariableDeclarator>,
): Array<NodePath<Identifier>> {
  const init = declarator.get('init') as NodePath<Expression>;
  const ids = new Set(getReferencesOutsideFunctions(init));
  const pattern = declarator.get('id');
  if (!pattern.isIdentifier()) {
    // @ts-expect-error: ReferencedIdentifier and denylist are not known on visitors
    pattern.traverse(ReferenceOutsideFunctionsVisitor, {ids});
  }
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

// Constants that a factory uses and that move above a value that they read.
const constantsAboveTheirDependencies = new WeakSet<VariableDeclarator>();

// Collects a variable that a constant reads, and all that it reads in turn.
// Returns `false` if one of them has no value at the top of the block, such as
// a class or an import, so that none of them moves.
function collectDependencies(
  binding: Binding,
  collected: Map<VariableDeclarator, NodePath>,
): boolean {
  const declarator = binding.path;
  if (!declarator.isVariableDeclarator()) {
    return (
      binding.kind === 'hoisted' ||
      binding.kind === 'param' ||
      declarator.isCatchClause()
    );
  }
  if (constantsAboveTheirDependencies.has(declarator.node)) {
    return false;
  }
  if (hoistedVariables.has(declarator.node) || collected.has(declarator.node)) {
    return true;
  }
  if (!isConstant(binding)) {
    return false;
  }
  collected.set(declarator.node, declarator);

  return getReferencesOfDeclarator(declarator).every(id => {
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
  recordHoistedNode(declarator);

  for (const id of getReferencesOfDeclarator(declarator)) {
    const dependency = binding.scope.bindings[id.node.name];
    assertIsNotVariableOfSwitch(dependency, id);
    const collected = new Map<VariableDeclarator, NodePath>();
    if (dependency && collectDependencies(dependency, collected)) {
      for (const [node, path] of collected) {
        hoistedVariables.add(node);
        recordHoistedNode(path);
      }
    } else if (dependency) {
      constantsAboveTheirDependencies.add(declarator.node);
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

// An import transform replaces a use of an import. `_a.default` reads a
// variable that is set below the hoisted call, `_a().default` loads the module.
function readsVariableOfImport(
  id: Identifier,
  replacement: Node,
  keepsImports: boolean,
): boolean {
  const expression = withoutTypeOnlyWrappers(replacement as Expression);
  if (expression === id) {
    return !keepsImports;
  }
  // A called import becomes `(0, _a.name)`.
  let root =
    expression.type === 'SequenceExpression'
      ? expression.expressions.at(-1)!
      : expression;
  while (root.type === 'MemberExpression') {
    root = root.object;
  }
  return root.type === 'Identifier';
}

// The methods that change an array, a `Map` or a `Set`. What any other method
// does to its object is not known, and most only read it.
const CHANGING_METHODS = new Set<string>([
  'add',
  'clear',
  'copyWithin',
  'delete',
  'fill',
  'pop',
  'push',
  'reverse',
  'set',
  'shift',
  'sort',
  'splice',
  'unshift',
]);

function isCallOfChangingMethod(callee: Node): boolean {
  return (
    (callee.type === 'MemberExpression' ||
      callee.type === 'OptionalMemberExpression') &&
    !callee.computed &&
    callee.property.type === 'Identifier' &&
    CHANGING_METHODS.has(callee.property.name)
  );
}

// `p.a = 1`, `[p.a] = values`, `p.list.push(1)`, `delete p.a` and
// `Object.assign(p, values)` for a reference `p`.
function writesThroughReference(reference: NodePath): boolean {
  let target = reference;
  while (
    (target.parentPath?.isMemberExpression() === true ||
      target.parentPath?.isOptionalMemberExpression() === true) &&
    target.key === 'object'
  ) {
    target = target.parentPath;
  }
  const {parentPath} = target;
  if (
    !parentPath?.isCallExpression() &&
    !parentPath?.isOptionalCallExpression()
  ) {
    return target !== reference && isWrittenTo(target);
  }
  const isAssigned =
    target.key === 0 &&
    getStaticPath(parentPath.node.callee)?.join('.') === 'Object.assign';
  return (
    isAssigned ||
    (target.key === 'callee' && isCallOfChangingMethod(target.node))
  );
}

// Code between an object or an array and the call can fill it, as in
// `const paths = {}; paths.a = './a';`, and that code stays below the call.
function findUseAboveCall(
  moduleName: NodePath,
  collectedBindings: Array<Binding>,
): string | undefined {
  const callStart = moduleName.getStatementParent()?.node.start;
  const collected = new Set(
    collectedBindings.map(binding => binding.path.node),
  );
  for (const binding of collectedBindings) {
    const declarator = binding.path.node;
    if (
      declarator.type !== 'VariableDeclarator' ||
      (declarator.init?.type !== 'ObjectExpression' &&
        declarator.init?.type !== 'ArrayExpression')
    ) {
      continue;
    }
    const isUsedAbove = binding.referencePaths.some(reference => {
      const {start} = reference.node;
      const user = reference.findParent(
        path =>
          hoistedStatements.has(path.node) ||
          (path.isVariableDeclarator() && collected.has(path.node)),
      );
      return (
        !user &&
        start != null &&
        callStart != null &&
        declarator.end != null &&
        start > declarator.end &&
        start < callStart
      );
    });
    const isChangedByFunction = binding.referencePaths
      .filter(writesThroughReference)
      .some(
        reference =>
          reference.findParent(path => path.isFunctionDeclaration()) != null,
      );
    if (isChangedByFunction) {
      return (
        `The module name of \`jest.mock()\` uses \`${binding.identifier.name}\`, which ` +
        'a function of the file changes. The hoisted call can run before that function.\n' +
        'Use a string, a constant that only the call uses, ' +
        'or `jest.doMock`, which is not hoisted.\n'
      );
    }
    if (isUsedAbove) {
      return (
        `The module name of \`jest.mock()\` uses \`${binding.identifier.name}\`, which ` +
        'the code above the call also uses. The hoisted call runs before that code.\n' +
        'Use a string, a constant that only the call uses, ' +
        'or `jest.doMock`, which is not hoisted.\n'
      );
    }
  }
  return undefined;
}

type PlaceOfVar = 'block of the call' | 'other block';

// A `var` is in the scope of its function, but gets its value in the block
// that declares it. Another plugin makes one of a `const` for old targets.
function getBlockOfVar(
  binding: Binding,
  moduleName: NodePath,
): PlaceOfVar | undefined {
  const declaration = binding.path.parentPath;
  const functionScope =
    moduleName.scope.getFunctionParent() ?? moduleName.scope.getProgramParent();
  if (
    binding.kind !== 'var' ||
    binding.scope !== functionScope ||
    !declaration?.isVariableDeclaration()
  ) {
    return undefined;
  }
  const container = declaration.parentPath.isExportNamedDeclaration()
    ? declaration.parentPath.parentPath
    : declaration.parentPath;
  const functionPath = binding.scope.path;
  const isBodyOfFunction =
    functionPath.isFunction() && container.parentPath === functionPath;
  if (container === functionPath || isBodyOfFunction) {
    return undefined;
  }
  if (moduleName.findParent(path => path === container) == null) {
    return 'other block';
  }
  // The head of a loop sets its variable before each run of the body.
  if (container.isFor()) {
    return undefined;
  }
  return container === moduleName.scope.path ? 'block of the call' : undefined;
}

// A `var` that moves to the top of its block must not read a `const` of a
// block, which stays in place.
function readsVariableOfBlock(binding: Binding): boolean {
  const declarator = binding.path;
  if (!declarator.isVariableDeclarator()) {
    return false;
  }
  const functionPath = binding.scope.path;
  return getReferencesOfDeclarator(declarator).some(id => {
    const dependency = id.scope.getBinding(id.node.name);
    return (
      dependency != null &&
      dependency.scope !== binding.scope &&
      dependency.scope.path.findParent(path => path === functionPath) != null
    );
  });
}

// Whether the call is in a conditional statement that is directly in the
// block of `scope`, with no function in between.
function isInConditionalOfScope(moduleName: NodePath, scope: Scope): boolean {
  for (let path = moduleName.parentPath; path; path = path.parentPath) {
    if (path.isFunction() || path.isClass()) {
      return false;
    }
    if (
      path.parentPath?.isBlock() === true &&
      path.parentPath.scope === scope
    ) {
      return isConditional(path.node);
    }
  }
  return false;
}

function getReferencedIdentifiers(path: NodePath): Set<NodePath<Identifier>> {
  const ids = new Set<NodePath<Identifier>>();
  if (path.isReferencedIdentifier()) {
    ids.add(path as NodePath<Identifier>);
  } else {
    // @ts-expect-error: ReferencedIdentifier and denylist are not known on visitors
    path.traverse(IDVisitor, {ids});
  }
  return ids;
}

// The module name runs with the hoisted call, so a variable of the same scope
// that it uses must move with the call.
function hoistVariablesOfModuleName(moduleName: NodePath): void {
  const checkedFunctions = new Set<Node>();

  // A function of the same scope that the module name can call runs with the
  // hoisted call, so what it reads needs a value there too.
  function hoistVariablesOfFunction(fn: NodePath): void {
    if (checkedFunctions.has(fn.node)) {
      return;
    }
    checkedFunctions.add(fn.node);
    for (const id of getReferencedIdentifiers(fn)) {
      hoistVariableOfIdentifier(id);
    }
  }

  function hoistVariableOfIdentifier(id: NodePath<Identifier>): void {
    const {name} = id.node;
    const binding = id.scope.getBinding(name);
    if (!binding || COVERAGE_VARIABLE.test(name)) {
      return;
    }
    if (
      binding.scope === moduleName.scope &&
      binding.path.isFunctionDeclaration()
    ) {
      hoistVariablesOfFunction(binding.path);
      return;
    }
    const blockOfVar = getBlockOfVar(binding, moduleName);
    const loop = binding.path.parentPath?.parentPath;
    // A conditional statement that holds only hoisted calls moves as a whole,
    // above the variables of the block that holds it.
    const isAboveConditional =
      binding.scope !== moduleName.scope &&
      binding.path.isVariableDeclarator() &&
      isInConditionalOfScope(moduleName, binding.scope);
    if (
      blockOfVar == null &&
      ((!isAboveConditional && binding.scope !== moduleName.scope) ||
        binding.kind === 'param' ||
        // A function declaration has its value at the top of its scope.
        binding.kind === 'hoisted' ||
        // The call stays within the loop or the `catch` that declares these.
        binding.path.isCatchClause() ||
        (loop?.isFor() === true &&
          moduleName.findParent(path => path === loop) != null))
    ) {
      return;
    }

    // An import has a value at the top when the output keeps ES modules,
    // which is known in `post`.
    if (binding.kind === 'module') {
      const program = binding.scope.getProgramParent().path.node as Program;
      const imports = importsInModuleNames.get(program) ?? [];
      // TypeScript replaces a type assertion with the identifier in it, and
      // the import transform then replaces what is in the place of both.
      let path: NodePath = id;
      while (
        path.parentPath != null &&
        TYPE_ONLY_WRAPPERS.has(path.parentPath.node.type)
      ) {
        path = path.parentPath;
      }
      importsInModuleNames.set(program, [...imports, {id: id.node, path}]);
      return;
    }

    const collected = new Map<VariableDeclarator, NodePath>();
    if (
      blockOfVar !== 'other block' &&
      binding.path.isVariableDeclarator() &&
      collectDependencies(binding, collected)
    ) {
      const collectedBindings = Object.values(binding.scope.bindings).filter(
        dependency => collected.has(dependency.path.node as VariableDeclarator),
      );
      const canMove = collectedBindings.every(
        dependency =>
          getBlockOfVar(dependency, moduleName) !== 'other block' &&
          !readsVariableOfBlock(dependency),
      );
      if (canMove) {
        const useAboveCall = findUseAboveCall(moduleName, collectedBindings);
        // A conditional statement with other code stays in place, below the
        // code that fills the object. One that moves is checked in `post`.
        if (useAboveCall != null && isAboveConditional) {
          return;
        }
        if (useAboveCall != null) {
          throw id.buildCodeFrameError(useAboveCall, ReferenceError);
        }
        for (const [node, path] of collected) {
          hoistedVariables.add(node);
          recordHoistedNode(path);
        }
        for (const dependency of collectedBindings) {
          const init = dependency.path.get('init');
          if (Array.isArray(init)) {
            continue;
          }
          if (init.isFunction()) {
            hoistVariablesOfFunction(init);
            continue;
          }
          // `{name: () => base}`: the module name can call such a function.
          init.traverse({
            Function(fn) {
              hoistVariablesOfFunction(fn);
              fn.skip();
            },
          });
        }
        return;
      }
    }
    // The check of the conditional statement in `post` reports this one.
    if (isAboveConditional) {
      return;
    }

    throw id.buildCodeFrameError(
      `The module name of \`jest.mock()\` uses \`${name}\`, which has no ` +
        'value yet where the hoisted call runs.\n' +
        'Use a string, a constant with a literal value, ' +
        'or `jest.doMock`, which is not hoisted.\n',
      ReferenceError,
    );
  }

  for (const id of getReferencedIdentifiers(moduleName)) {
    hoistVariableOfIdentifier(id);
  }
}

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
    hoistVariablesOfModuleName(args[0]);
    if (!args[0].isStringLiteral()) {
      const statement = args[0].findParent(path =>
        path.isExpressionStatement(),
      );
      if (statement) {
        statementsWithComputedModuleName.add(statement.node);
      }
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
        COVERAGE_VARIABLE.test(name);

      if (!isAllowedIdentifier) {
        const ownBinding = scope.bindings[name];
        const binding =
          ownBinding && isInAnotherSwitchCase(ownBinding.path, id)
            ? undefined
            : ownBinding;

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
  for (const binding of getWrittenJestGlobals(moduleFactory.scope)) {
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

const writtenJestGlobals = new WeakMap<Scope, Array<Binding>>();

// The imports from `@jest/globals` that the file assigns to. A file has many
// bindings and many factories, so they are collected once per file.
function getWrittenJestGlobals(scope: Scope): Array<Binding> {
  const programScope = scope.getProgramParent();
  let bindings = writtenJestGlobals.get(programScope);
  if (!bindings) {
    bindings = Object.values(programScope.bindings).filter(binding => {
      if (
        binding.kind !== 'module' ||
        binding.constantViolations.length === 0
      ) {
        return false;
      }
      const declaration = binding.path.parentPath;
      return (
        declaration?.isImportDeclaration() === true &&
        declaration.node.source.value === JEST_GLOBALS_MODULE_NAME
      );
    });
    writtenJestGlobals.set(programScope, bindings);
  }
  return bindings;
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

// A check on the nodes, so that most statements get no paths. The root of
// the call chain is `jest` or, in a file that imports `@jest/globals`, an import.
function canBeCallOnJestObject(
  statement: NodePath<ExpressionStatement>,
  importsJestGlobals: boolean,
): boolean {
  const {expression} = statement.node;
  let root: Node = expression;
  let hasHoistableFunction = false;
  while (
    root.type === 'CallExpression' &&
    root.callee.type === 'MemberExpression' &&
    !root.callee.computed
  ) {
    const {property} = root.callee;
    hasHoistableFunction ||=
      property.type === 'Identifier' && property.name in FUNCTIONS;
    root = root.callee.object;
  }
  if (root === expression) {
    return false;
  }
  if (root.type === 'MemberExpression') {
    root = root.object;
  }
  if (
    root.type !== 'Identifier' ||
    (root.name !== JEST_GLOBAL_NAME &&
      !(
        importsJestGlobals &&
        statement.scope.getBinding(root.name)?.kind === 'module'
      ))
  ) {
    return false;
  }
  // Inside a hoisted call, every use of `jest` goes through the getter.
  return (
    hasHoistableFunction || filesWithHoistedJestExpressions.has(statement.hub)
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
    filesWithHoistedJestExpressions.add(expr.hub);
    return {
      hoist: functionIsHoistable,
      path: jestObjExpr,
    };
  }

  return null;
};

// True for a statement of a static block, also in a block within it.
function isInStaticBlock(statement: NodePath): boolean {
  const owner = statement.findParent(
    path => path.isStaticBlock() || path.isFunction() || path.isProgram(),
  );
  return owner?.isStaticBlock() === true;
}

// Returns a `this` or `super` of the class that a statement of a static block
// reads when it runs. The code above the statement can set a property of it.
function findThisOfStaticBlock(
  statement: NodePath,
  t: typeof babelCore.types,
): NodePath | undefined {
  let found: NodePath | undefined;
  function stop(path: NodePath) {
    found = path;
    path.stop();
  }
  statement.traverse({
    Class(path) {
      path.skip();
    },
    Function(path) {
      if (
        !path.isArrowFunctionExpression() ||
        isMockFactory(path.node, path.parent, t)
      ) {
        path.skip();
      }
    },
    Super: stop,
    ThisExpression: stop,
  });
  return found;
}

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

// The search goes through statements such as `try`, up to the function.
function findConditionalAncestor(statement: NodePath): Node | undefined {
  for (let path = statement.parentPath; path; path = path.parentPath) {
    if (CONDITIONAL_STATEMENTS.has(path.node.type)) {
      return path.node;
    }
    if (path.isFunction() || path.isClass()) {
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

// `cov_1a2b3c().s[0]++`, which the coverage plugin adds to every statement.
function isCoverageCounter(node: Node): boolean {
  if (
    node.type !== 'ExpressionStatement' ||
    node.expression.type !== 'UpdateExpression'
  ) {
    return false;
  }
  let target: Node = node.expression.argument;
  while (target.type === 'MemberExpression') {
    target = target.object;
  }
  return (
    target.type === 'CallExpression' &&
    target.callee.type === 'Identifier' &&
    target.callee.name.startsWith(COVERAGE_FUNCTION_PREFIX)
  );
}

// Returns a hoisted call of the conditional statement `root` that has no other
// code in its own block, so hoisting it in that block moves it above nothing.
function findCallWithoutOtherCode(
  root: Node,
  node: Node,
  block: Node | null,
  t: typeof babelCore.types,
): Node | undefined {
  if (t.isFunction(node)) {
    return undefined;
  }
  const hasOtherCodeInBlock =
    block?.type === 'BlockStatement' &&
    block.body.some(statement => findOtherCode(statement));
  // A conditional statement in a block moves to the top of that block, or
  // is checked on its own when it holds other code.
  if (
    node !== root &&
    block?.type === 'BlockStatement' &&
    isConditional(node)
  ) {
    const moves =
      !findOtherCode(node) && findConditionalHoistedCall(node, t) != null;
    return moves && !hasOtherCodeInBlock ? node : undefined;
  }
  if (hoistedStatements.has(node)) {
    return hasOtherCodeInBlock || !findConditionalHoistedCall(node, t)
      ? undefined
      : node;
  }
  // A label and its statement are in the block of the label.
  const blockOfChildren = node.type === 'LabeledStatement' ? block : node;
  const keys = t.VISITOR_KEYS[node.type] ?? [];
  for (const key of keys) {
    const children = getChildren(node, key);
    for (const child of children) {
      const call = findCallWithoutOtherCode(root, child, blockOfChildren, t);
      if (call) {
        return call;
      }
    }
  }
  return undefined;
}

// Returns code of a conditional statement that is not a hoisted call, and so
// cannot move to the top of the block with the statement.
function findOtherCode(node: Node): Node | undefined {
  if (
    hoistedStatements.has(node) ||
    STATEMENTS_THAT_CAN_MOVE.has(node.type) ||
    isCoverageCounter(node)
  ) {
    return undefined;
  }
  if (node.type === 'VariableDeclaration') {
    const isHoisted = node.declarations.every(declarator =>
      hoistedVariables.has(declarator),
    );
    return isHoisted ? undefined : node;
  }
  if (
    !PARTS_OF_A_CONDITIONAL_STATEMENT.has(node.type) &&
    !CONDITIONAL_STATEMENTS.has(node.type)
  ) {
    return node;
  }
  for (const key of BODY_KEYS) {
    const children = getChildren(node, key);
    for (const child of children) {
      const otherCode = findOtherCode(child);
      if (otherCode) {
        return otherCode;
      }
    }
  }
  return undefined;
}

// What a statement next to a conditional statement declares or sets. `path`
// is `['process', 'env', 'MOCK']` for `process.env.MOCK = '1'`.
type SiblingVariable = {
  path: Array<string>;
  kind: 'called' | 'declared' | 'set';
  requiredModule?: string;
};

// A computed property ends the path: `config[key].mock` gives `['config']`.
function getStaticPath(node: Node): Array<string> | null {
  const properties: Array<string> = [];
  let current = node;
  while (
    current.type === 'MemberExpression' ||
    current.type === 'OptionalMemberExpression'
  ) {
    const {property} = current;
    if (!current.computed && property.type === 'Identifier') {
      properties.unshift(property.name);
    } else if (property.type === 'StringLiteral') {
      properties.unshift(property.value);
    } else {
      properties.length = 0;
    }
    current = current.object;
  }
  return current.type === 'Identifier' ? [current.name, ...properties] : null;
}

// The module of `require('a')`, also within a call of an interop helper.
function getRequiredModule(node: Node | null | undefined): string | undefined {
  let current = node;
  while (current?.type === 'CallExpression') {
    const [argument] = current.arguments;
    if (
      current.callee.type === 'Identifier' &&
      current.callee.name === 'require' &&
      argument?.type === 'StringLiteral'
    ) {
      return argument.value;
    }
    current = argument;
  }
  return undefined;
}

// `var _temp;`, which another plugin adds for a value that an expression of
// the source sets before it reads it, as for `a ?? b` with old targets.
function isTemporary(declarator: VariableDeclarator): boolean {
  return declarator.init == null && declarator.loc == null;
}

function getDeclaredVariables(
  statement: Node,
  t: typeof babelCore.types,
): Array<SiblingVariable> {
  const declaration =
    statement.type === 'ExportNamedDeclaration' && statement.declaration
      ? statement.declaration
      : statement;
  if (declaration.type === 'VariableDeclaration') {
    return declaration.declarations
      .filter(
        declarator =>
          !hoistedVariables.has(declarator) && !isTemporary(declarator),
      )
      .flatMap(declarator =>
        Object.keys(t.getBindingIdentifiers(declarator)).map(name => ({
          kind: 'declared' as const,
          path: [name],
          requiredModule: getRequiredModule(declarator.init),
        })),
      );
  }
  if (declaration.type === 'TSEnumDeclaration') {
    return [{kind: 'declared', path: [declaration.id.name]}];
  }
  // An `import` that is still in the output runs before the code of its file.
  if (declaration.type === 'ImportDeclaration') {
    return [];
  }
  // A helper function of another plugin has a value at the top of the block.
  if (declaration.type === 'FunctionDeclaration' && declaration.loc == null) {
    return [];
  }
  // Without the parameters of a function declaration.
  return Object.keys(t.getBindingIdentifiers(declaration, false, true)).map(
    name => ({kind: 'declared', path: [name]}),
  );
}

function setsVariable(parent: Node | null, node: Node): boolean {
  return (
    (parent?.type === 'AssignmentExpression' && parent.left === node) ||
    (parent?.type === 'UpdateExpression' && parent.argument === node)
  );
}

// `['MOCK']` for `{MOCK: '1'}`, and `null` when a name is not in the source.
function getPropertyNames(node: Node): Array<string> | null {
  if (node.type !== 'ObjectExpression') {
    return null;
  }
  const names: Array<string> = [];
  for (const property of node.properties) {
    if (property.type === 'SpreadElement' || property.computed) {
      return null;
    }
    const {key} = property;
    if (key.type === 'Identifier') {
      names.push(key.name);
    } else if (key.type === 'StringLiteral') {
      names.push(key.value);
    } else {
      return null;
    }
  }
  return names;
}

// `['process', 'env', 'MOCK']` for `process.env.MOCK = '1'`, for
// `delete process.env.MOCK` and for `Object.assign(process.env, {MOCK: '1'})`.
function getPathsThatNodeSets(node: Node): Array<Array<string>> {
  let target: Node | undefined;
  if (node.type === 'AssignmentExpression') {
    target = node.left;
  } else if (
    node.type === 'UpdateExpression' ||
    (node.type === 'UnaryExpression' && node.operator === 'delete')
  ) {
    target = node.argument;
  } else if (
    node.type === 'CallExpression' &&
    getStaticPath(node.callee)?.join('.') === 'Object.assign'
  ) {
    const [assigned, ...sources] = node.arguments;
    const path = assigned ? getStaticPath(assigned) : null;
    const names = sources.map(getPropertyNames);
    if (path && names.every(sourceNames => sourceNames != null)) {
      return names.flat().map(name => [...path, name]);
    }
    target = assigned;
  }
  if (!target) {
    return [];
  }
  return getPathsOfTarget(target);
}

// The paths that an assignment to `target` sets, also those in a
// destructuring pattern: `({a: process.env.MOCK} = values)`.
function getPathsOfTarget(assigned: Node): Array<Array<string>> {
  let target = assigned;
  while (target.type === 'AssignmentPattern' || target.type === 'RestElement') {
    target =
      target.type === 'AssignmentPattern' ? target.left : target.argument;
  }
  const path = getStaticPath(target);
  if (path) {
    return [path];
  }
  if (target.type === 'ObjectPattern') {
    return target.properties.flatMap(property =>
      getPathsOfTarget(
        property.type === 'RestElement' ? property.argument : property.value,
      ),
    );
  }
  if (target.type === 'ArrayPattern') {
    return target.elements.flatMap(element =>
      element ? getPathsOfTarget(element) : [],
    );
  }
  return [];
}

// At the top of its block a statement runs above every statement next to it:
// above their declarations, and above what the ones before it set.
type VariableOfBlock = {
  isAboveOnly: boolean;
  position: number;
  statement: Node;
  variable: SiblingVariable;
};
// What the statements of a block declare and set, by the first name of the
// path, so that a statement looks up only the names that it uses.
type VariablesOfBlock = {
  byName: Map<string, Array<VariableOfBlock>>;
  positions: Map<Node, number>;
  // What the statements set is collected up to the statement that asks.
  setUpTo: number;
  statements: Array<Node>;
};
type SiblingVariablesCache = Map<Array<Node>, VariablesOfBlock>;
type SiblingVariableKind = SiblingVariable['kind'];
type SiblingVariables = {
  kinds: ReadonlySet<SiblingVariableKind>;
  ofBlock: VariablesOfBlock;
  position: number;
  siblings: Array<Node>;
};

const DECLARED_OR_SET: ReadonlySet<SiblingVariableKind> = new Set([
  'declared',
  'set',
]);
const SET_OR_CALLED: ReadonlySet<SiblingVariableKind> = new Set([
  'called',
  'set',
]);

// What a statement sets, also in the statements in it, but not in a function.
function getVariablesThatStatementSets(
  statement: Node,
  t: typeof babelCore.types,
): Array<SiblingVariable> {
  const set: Array<SiblingVariable> = [];

  function collectVariables(node: Node, shadowed: ReadonlySet<string>) {
    if (t.isFunction(node)) {
      return;
    }
    if (node.type === 'VariableDeclaration' && node.kind === 'var') {
      set.push(...getDeclaredVariables(node, t));
    }
    for (const path of getPathsThatNodeSets(node)) {
      if (!shadowed.has(path[0])) {
        set.push({kind: 'set', path});
      }
    }
    // A method can change its object, as `list.push('./a')` does.
    if (
      (node.type === 'CallExpression' ||
        node.type === 'OptionalCallExpression') &&
      isCallOfChangingMethod(node.callee)
    ) {
      const path = getStaticPath((node.callee as MemberExpression).object);
      if (path && !shadowed.has(path[0])) {
        set.push({kind: 'called', path});
      }
    }
    const keys = t.VISITOR_KEYS[node.type] ?? [];
    for (const key of keys) {
      const inner = withOwnDeclarations(shadowed, node, key, t);
      const children = getChildren(node, key);
      for (const child of children) {
        collectVariables(child, inner);
      }
    }
  }
  collectVariables(statement, new Set());

  return set;
}

function addVariablesOfBlock(
  {byName}: VariablesOfBlock,
  variables: Array<SiblingVariable>,
  getterName: string,
  entry: Omit<VariableOfBlock, 'variable'>,
): void {
  for (const variable of variables) {
    const name = variable.path[0];
    if (name === getterName || name.startsWith(COVERAGE_FUNCTION_PREFIX)) {
      continue;
    }
    const ofName = byName.get(name);
    if (ofName) {
      ofName.push({...entry, variable});
    } else {
      byName.set(name, [{...entry, variable}]);
    }
  }
}

function getVariablesOfBlock(
  siblings: Array<Node>,
  getterName: string,
  t: typeof babelCore.types,
): VariablesOfBlock {
  const ofBlock: VariablesOfBlock = {
    byName: new Map(),
    positions: new Map(),
    setUpTo: 0,
    statements: [...siblings],
  };
  for (const [position, statement] of siblings.entries()) {
    ofBlock.positions.set(statement, position);
    addVariablesOfBlock(
      ofBlock,
      getDeclaredVariables(statement, t),
      getterName,
      {
        isAboveOnly: false,
        position,
        statement,
      },
    );
  }
  return ofBlock;
}

function getSiblingVariables(
  statement: NodePath,
  getterName: string,
  cache: SiblingVariablesCache,
  t: typeof babelCore.types,
  kinds: ReadonlySet<SiblingVariableKind> = DECLARED_OR_SET,
): SiblingVariables {
  const siblings = statement.container as Array<Node>;
  let ofBlock = cache.get(siblings);
  // A statement that was added to the block after the search is not in it.
  if (!ofBlock?.positions.has(statement.node)) {
    ofBlock = getVariablesOfBlock(siblings, getterName, t);
    cache.set(siblings, ofBlock);
  }
  const position = ofBlock.positions.get(statement.node)!;
  for (; ofBlock.setUpTo < position; ofBlock.setUpTo++) {
    const sibling = ofBlock.statements[ofBlock.setUpTo];
    addVariablesOfBlock(
      ofBlock,
      getVariablesThatStatementSets(sibling, t),
      getterName,
      {isAboveOnly: true, position: ofBlock.setUpTo, statement: sibling},
    );
  }
  return {kinds, ofBlock, position, siblings};
}

function findSiblingVariable(
  {kinds, ofBlock, position, siblings}: SiblingVariables,
  path: Array<string>,
  node: Node,
  parent: Node | null,
): SiblingVariable | undefined {
  return ofBlock.byName.get(path[0])?.find(
    candidate =>
      candidate.position !== position &&
      (candidate.position < position || !candidate.isAboveOnly) &&
      kinds.has(candidate.variable.kind) &&
      (candidate.variable.kind === 'called'
        ? readsObjectOfMethodCall(candidate.variable.path, path, node, parent)
        : overlaps(candidate.variable.path, path)) &&
      // A statement that the plugin has moved is no longer next to this one.
      siblings.includes(candidate.statement),
  )?.variable;
}

// The names that a node declares for the code under `key`: a block, a
// `switch`, the head of a loop, a function with its parameters, or a `catch`.
function getOwnDeclarations(
  node: Node,
  key: string,
  t: typeof babelCore.types,
): Array<string> {
  let candidates: Array<Node | null | undefined> = [];
  if (node.type === 'BlockStatement') {
    candidates = node.body.filter(isNotVar);
  } else if (node.type === 'StaticBlock') {
    candidates = [
      ...node.body.filter(isNotVar),
      ...node.body.flatMap(statement => getVarDeclarations(statement, t)),
    ];
  } else if (node.type === 'SwitchStatement') {
    candidates =
      key === 'discriminant'
        ? []
        : node.cases
            .flatMap(switchCase => switchCase.consequent)
            .filter(isNotVar);
  } else if (node.type === 'ForStatement') {
    candidates = [node.init];
  } else if (node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
    candidates = [node.left];
  } else if (node.type === 'CatchClause') {
    return node.param ? Object.keys(t.getBindingIdentifiers(node.param)) : [];
  } else if (t.isFunction(node)) {
    const ownName = node.type === 'FunctionExpression' ? node.id : null;
    // A default value of a parameter does not see a `var` of the body.
    const variables = key === 'body' ? getVarDeclarations(node.body, t) : [];
    return [ownName, ...node.params, ...variables].flatMap(child =>
      child ? Object.keys(t.getBindingIdentifiers(child)) : [],
    );
  }
  return candidates.flatMap(candidate =>
    candidate && t.isDeclaration(candidate)
      ? Object.keys(t.getBindingIdentifiers(candidate, false, true))
      : [],
  );
}

// The `var` declarations of a function body, also those in nested statements.
function getVarDeclarations(
  node: Node,
  t: typeof babelCore.types,
): Array<VariableDeclaration> {
  if (t.isFunction(node) || node.type === 'StaticBlock') {
    return [];
  }
  if (node.type === 'VariableDeclaration') {
    return node.kind === 'var' ? [node] : [];
  }
  const keys = t.VISITOR_KEYS[node.type] ?? [];
  return keys
    .flatMap(key => getChildren(node, key))
    .flatMap(child => getVarDeclarations(child, t));
}

// A `var` belongs to the function, not to the block that holds it.
function isNotVar(statement: Node): boolean {
  return statement.type !== 'VariableDeclaration' || statement.kind !== 'var';
}

const NODES_WITH_OWN_DECLARATIONS = new Set<string>([
  'BlockStatement',
  'CatchClause',
  'ForInStatement',
  'ForOfStatement',
  'ForStatement',
  'StaticBlock',
  'SwitchStatement',
]);

function withOwnDeclarations(
  shadowed: ReadonlySet<string>,
  node: Node,
  key: string,
  t: typeof babelCore.types,
): ReadonlySet<string> {
  // Most nodes are of another type, and this runs for each key of each node.
  if (!NODES_WITH_OWN_DECLARATIONS.has(node.type) && !t.isFunction(node)) {
    return shadowed;
  }
  const declared = getOwnDeclarations(node, key, t);
  return declared.length > 0 ? new Set([...shadowed, ...declared]) : shadowed;
}

function overlaps(path: Array<string>, other: Array<string>): boolean {
  const length = Math.min(path.length, other.length);
  return path.slice(0, length).every((name, index) => name === other[index]);
}

// `list[0]` and `config.dir` read what `list.push()` and `config.load()` can
// change. A call such as `path.join()` after `path.resolve()` does not.
function readsObjectOfMethodCall(
  object: Array<string>,
  path: Array<string>,
  node: Node,
  parent: Node | null,
): boolean {
  const isCallee =
    (parent?.type === 'CallExpression' ||
      parent?.type === 'OptionalCallExpression') &&
    parent.callee === node;
  // A method cannot change a string, so `name` alone is not such a read.
  const isProperty = node.type !== 'Identifier';
  return (
    isProperty &&
    !isCallee &&
    path.length <= object.length + 1 &&
    overlaps(object, path)
  );
}

type UseOfSiblingVariable = {node: Node; variable: SiblingVariable};

function findUseOfSiblingVariable(
  statement: Node,
  variables: SiblingVariables,
  t: typeof babelCore.types,
): UseOfSiblingVariable | undefined {
  let use: UseOfSiblingVariable | undefined;

  function visit(
    node: Node,
    parent: Node | null,
    shadowed: ReadonlySet<string>,
  ): boolean {
    if (isMockFactory(node, parent, t)) {
      return false;
    }

    const path = getStaticPath(node);
    if (path) {
      const isUse =
        node.type !== 'Identifier' ||
        (parent != null &&
          (t.isReferenced(node, parent) || setsVariable(parent, node)));
      const variable =
        isUse && !shadowed.has(path[0])
          ? findSiblingVariable(variables, path, node, parent)
          : undefined;
      if (variable) {
        use = {node, variable};
        return true;
      }
      // Of `config[key].mock` only `key` is left to visit.
      let current = node;
      while (
        current.type === 'MemberExpression' ||
        current.type === 'OptionalMemberExpression'
      ) {
        if (current.computed && visit(current.property, current, shadowed)) {
          return true;
        }
        current = current.object;
      }
      return false;
    }

    const keys = t.VISITOR_KEYS[node.type] ?? [];
    for (const key of keys) {
      const inner = withOwnDeclarations(shadowed, node, key, t);
      const children = getChildren(node, key);
      if (children.some(child => visit(child, node, inner))) {
        return true;
      }
    }
    return false;
  }

  visit(statement, null, new Set());
  return use;
}

function describeUse({kind, path, requiredModule}: SiblingVariable): string {
  if (requiredModule != null) {
    return `it uses a value from \`${requiredModule}\`, which is loaded in the same block`;
  }
  const name = path.join('.');
  if (kind === 'called') {
    return `it uses \`${name}\`, and the code above it calls a method of \`${name}\``;
  }
  return kind === 'declared'
    ? `it uses \`${name}\`, which is declared in the same block`
    : `it uses \`${name}\`, which the code above it sets`;
}

function createNotHoistableMessage(
  statement: Node,
  reason: string,
  t: typeof babelCore.types,
  moves: 'statement' | 'call' | 'call in a static block' = 'statement',
): string {
  const call = findConditionalHoistedCall(statement, t);
  const property =
    call?.type === 'CallExpression' &&
    call.callee.type === 'MemberExpression' &&
    call.callee.property.type === 'Identifier'
      ? call.callee.property.name
      : 'mock';
  const notHoisted = NOT_HOISTED_FUNCTIONS[property];
  const rules = {
    call: 'in a conditional statement that holds other code is hoisted to the top of its own block. This call',
    'call in a static block':
      'in a class static block is hoisted to the top of its own block. This call',
    statement:
      'in a conditional statement is hoisted together with that statement. This statement',
  };
  const place =
    moves === 'call in a static block'
      ? 'static block'
      : 'conditional statement';
  return `\`jest.${property}\` ${rules[moves]} cannot be hoisted: ${reason}.\n${
    notHoisted
      ? `Use \`jest.${notHoisted}\`, which is not hoisted, to keep the call in place.\n`
      : `Move the call out of the ${place}.\n`
  }`;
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
  declareJestGlobalsGetterIdentifier: () => Identifier;
  declareJestObjGetterIdentifier: () => Identifier;
  importsJestGlobals: boolean;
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
      this.importsJestGlobals = program.node.body.some(
        statement =>
          statement.type === 'ImportDeclaration' &&
          statement.source.value === JEST_GLOBALS_MODULE_NAME,
      );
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
        if (!canBeCallOnJestObject(exprStmt, this.importsJestGlobals)) {
          return;
        }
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
        if (!jestObjInfo.hoist) {
          return;
        }

        hoistedJestGetters.add(jestCallExpr);
        hoistedStatements.add(exprStmt.node);
        recordHoistedNode(jestObjInfo.path);
        // A statement that another plugin made has no location.
        if (findConditionalAncestor(exprStmt)?.loc != null) {
          conditionalJestGetters.add(jestCallExpr);
        }
      },
    },
    // in `post` to make sure we come after an import transform and can unshift above the `require`s
    post({path: program}) {
      const keepsImports = program.node.body.some(
        statement => statement.type === 'ImportDeclaration',
      );
      const importInModuleName = (
        importsInModuleNames.get(program.node) ?? []
      ).find(({id, path}) =>
        readsVariableOfImport(id, path.node, keepsImports),
      );
      if (importInModuleName) {
        throw program.hub.buildError(
          importInModuleName.id,
          `The module name of \`jest.mock()\` uses \`${importInModuleName.id.name}\`, ` +
            'which is imported. The import is loaded below the hoisted call.\n' +
            'Use a string, or `jest.doMock`, which is not hoisted.\n',
          ReferenceError,
        );
      }

      type Item = {calls: Array<Statement>; vars: Array<Statement>};

      const getterName = this.jestObjGetterIdentifier?.name;
      const hoistedNodes = hoistedNodesOfFiles.get(program.hub);
      // Without the getter, the visitor has replaced no `jest` object. A
      // factory of a call that stays in place can still use a constant.
      if (getterName == null && !hoistedNodes) {
        return;
      }
      const stack: Array<Item> = [{calls: [], vars: []}];
      const movingStatements = new Set<Node>();
      const siblingVariables: SiblingVariablesCache = new Map();
      // The traversal creates a path for each node, so it visits only the
      // nodes with a hoisted node in them when it can reach all from there.
      const ancestors =
        hoistedNodes && canReachAllHoistedNodes(program.node, hoistedNodes, t)
          ? hoistedNodes.ancestors
          : null;
      function hasNoHoistedNode(path: NodePath): boolean {
        return ancestors != null && !ancestors.has(path.node);
      }
      program.traverse({
        enter(path) {
          if (hasNoHoistedNode(path)) {
            path.skip();
          }
        },
        'DoWhileStatement|ForInStatement|ForOfStatement|ForStatement|IfStatement|LabeledStatement|SwitchStatement|WhileStatement|WithStatement':
          {
            enter(statement: NodePath) {
              const {node} = statement;
              const parent = statement.parentPath;
              if (
                getterName == null ||
                !(parent?.isBlock() || parent?.isStaticBlock()) ||
                !isConditional(node) ||
                statement.findParent(path => movingStatements.has(path.node)) ||
                !findConditionalHoistedCall(node, t)
              ) {
                return;
              }
              function buildError(culprit: Node, reason: string) {
                return statement.hub.buildError(
                  culprit.loc ? culprit : node,
                  createNotHoistableMessage(node, reason, t),
                  ReferenceError,
                );
              }

              // With other code the statement stays in place, and a call in
              // it moves to the top of its own block.
              const otherCode = findOtherCode(node);
              if (otherCode) {
                if (findCallWithoutOtherCode(node, node, null, t)) {
                  throw buildError(
                    otherCode,
                    'it holds other code than hoisted calls',
                  );
                }
                return;
              }

              const use = findUseOfSiblingVariable(
                node,
                getSiblingVariables(statement, getterName, siblingVariables, t),
                t,
              );
              if (use) {
                throw buildError(use.node, describeUse(use.variable));
              }
              const thisOfStaticBlock = isInStaticBlock(statement)
                ? findThisOfStaticBlock(statement, t)
                : undefined;
              if (thisOfStaticBlock) {
                const name = thisOfStaticBlock.isSuper() ? 'super' : 'this';
                throw buildError(
                  thisOfStaticBlock.node,
                  `it uses \`${name}\`, which the code above it can change`,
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
          // A skipped block gets no `exit`.
          enter(path) {
            if (hasNoHoistedNode(path)) {
              path.skip();
              return;
            }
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
        // A `case` is not a block, but its variables stay at the top of it.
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
          const parent = statement.parentPath;
          if (!parent || !(parent.isBlock() || parent.isStaticBlock())) {
            return;
          }
          const thisOfStaticBlock = isInStaticBlock(statement)
            ? findThisOfStaticBlock(statement, t)
            : undefined;
          if (thisOfStaticBlock) {
            const name = thisOfStaticBlock.isSuper() ? 'super' : 'this';
            throw statement.hub.buildError(
              thisOfStaticBlock.node,
              createNotHoistableMessage(
                statement.node,
                `it uses \`${name}\`, which the code above it can change`,
                t,
                'call in a static block',
              ),
              ReferenceError,
            );
          }

          // In a conditional statement that stays in place, the call moves
          // above the other code of its block.
          if (getterName != null && conditionalJestGetters.has(callExpr.node)) {
            const use = findUseOfSiblingVariable(
              statement.node,
              getSiblingVariables(statement, getterName, siblingVariables, t),
              t,
            );
            if (use) {
              throw statement.hub.buildError(
                use.node.loc ? use.node : statement.node,
                createNotHoistableMessage(
                  statement.node,
                  describeUse(use.variable),
                  t,
                  'call',
                ),
                ReferenceError,
              );
            }
          }

          // A module name can read a value that the code above the call sets,
          // as in `process.env.FILE = 'a'; jest.mock(process.env.FILE, ...)`,
          // or an object that it fills with a method call.
          if (
            getterName != null &&
            statementsWithComputedModuleName.has(mockStmt.node)
          ) {
            const use = findUseOfSiblingVariable(
              statement.node,
              getSiblingVariables(
                statement,
                getterName,
                siblingVariables,
                t,
                SET_OR_CALLED,
              ),
              t,
            );
            if (use) {
              throw statement.hub.buildError(
                use.node.loc ? use.node : statement.node,
                `\`jest.mock\` is hoisted to the top of its block. This call cannot be hoisted: ${describeUse(use.variable)}.\n` +
                  'Use a string, or `jest.doMock`, which is not hoisted.\n',
                ReferenceError,
              );
            }
          }

          stack.at(-1)!.calls.push(statement.node as Statement);
          statement.remove();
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
          // The move changes what the statements around the variable declare.
          siblingVariables.clear();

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
