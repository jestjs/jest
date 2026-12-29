/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  type CompileFunctionOptions,
  SourceTextModule,
  type Context as VMContext,
  type Module as VMModule,
  compileFunction,
} from 'node:vm';
import type {
  InjectedModuleArguments,
  JestEnvironment,
  Module,
  ModuleWrapper,
} from '@jest/environment';
import {handlePotentialSyntaxError} from '@jest/transform';
import type {Config, Global} from '@jest/types';
import Resolver from 'jest-resolve';
import {invariant, isError, isNonNullable} from 'jest-util';
import type {JestGlobals} from './JestGlobals';
import type {Resolution} from './Resolution';
import type {TestMainModule} from './TestMainModule';
import type {TransformCache, TransformOptions} from './TransformCache';
import type {RequireBuilder} from './cjsRequire';
import type {
  ImportAttributes,
  InitialModule,
  ModuleRegistry,
} from './moduleTypes';
import {runtimeSupportsVmModules} from './nodeCapabilities';

export type ExecResult = 'loaded' | 'env-disposed';

// TODO: replace with Node's own check when
// https://github.com/nodejs/node/issues/68606 lands.
// The message lists of Node's `ShouldRetryAsESM`:
// https://github.com/nodejs/node/blob/c2dba96529619900a8ad504a752dab64b12b4c6d/src/node_contextify.cc#L1614-L1643
const ESM_SYNTAX_ERROR_MESSAGES = [
  'Cannot use import statement outside a module',
  "Unexpected token 'export'",
  "Cannot use 'import.meta' outside a module",
];
// Errors of code that may be valid as a module: a redeclared CommonJS
// variable, or top-level `await` in one of its forms. Other syntax errors
// have these messages too.
const MAYBE_ESM_SYNTAX_ERROR_MESSAGES = [
  "Identifier 'module' has already been declared",
  "Identifier 'exports' has already been declared",
  "Identifier 'require' has already been declared",
  "Identifier '__filename' has already been declared",
  "Identifier '__dirname' has already been declared",
  'await is only valid in async functions and the top level bodies of modules',
  'missing ) after argument list',
  'SyntaxError: Unexpected',
];

const NODE_MODULE_PARAMETERS = [
  'module',
  'exports',
  'require',
  '__dirname',
  '__filename',
];

function compilesAsModule(scriptSource: string, context: VMContext): boolean {
  try {
    // eslint-disable-next-line no-new
    new SourceTextModule(scriptSource, {context});
    return true;
  } catch {
    return false;
  }
}

// Stands in for `compilesAsModule` where vm modules are missing. Unlike a
// module, the function accepts `return`, `new.target`, `<!--` comments and
// duplicate function declarations.
function compilesAsModuleBody(
  scriptSource: string,
  context: VMContext,
): boolean {
  try {
    compileFunction(`"use strict";(async () => {${scriptSource}\n})`, [], {
      parsingContext: context,
    });
    return true;
  } catch (error) {
    return (
      isError(error) &&
      ESM_SYNTAX_ERROR_MESSAGES.some(known => error.message.includes(known))
    );
  }
}

function isEsmSyntaxError(
  error: unknown,
  scriptSource: string,
  context: VMContext,
): boolean {
  if (!isError(error) || error.name !== 'SyntaxError') {
    return false;
  }
  const message = `SyntaxError: ${error.message}`;
  function isInMessage(known: string) {
    return message.includes(known);
  }
  if (ESM_SYNTAX_ERROR_MESSAGES.some(isInMessage)) {
    return true;
  }
  if (!MAYBE_ESM_SYNTAX_ERROR_MESSAGES.some(isInMessage)) {
    return false;
  }
  return runtimeSupportsVmModules
    ? compilesAsModule(scriptSource, context)
    : compilesAsModuleBody(scriptSource, context);
}

export function createRequireEsmError(
  modulePath: string,
): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new Error(
    `Must use import to load ES Module: ${modulePath}\n\n` +
      'The file contains ESM syntax (import/export) that could not be ' +
      'executed as CommonJS. Either:\n' +
      '  - Configure a transform (e.g. babel-jest) that compiles this ' +
      'file to CommonJS (see https://jestjs.io/docs/code-transformation)\n' +
      '  - If the file is in "node_modules", allow it to be transformed by ' +
      'adjusting "transformIgnorePatterns" (see ' +
      'https://jestjs.io/docs/configuration#transformignorepatterns-arraystring)\n' +
      '  - On Node v24.9+, run Node with --experimental-vm-modules, which ' +
      'Jest needs to load ES modules from the test runtime ' +
      '(see https://jestjs.io/docs/ecmascript-modules#require-of-esm)',
  );
  error.code = 'ERR_REQUIRE_ESM';
  return error;
}

// Thrown by the CJS-as-ESM fallback paths when a file has ESM syntax but no
// ESM marker (.mjs / "type":"module"). Callers catch it by instanceof and
// retry with loadEsmModule / requireEsm. The original error is in `.cause`.
export class CjsParseError extends SyntaxError {
  override name = 'CjsParseError';
  constructor(
    cause: Error,
    readonly modulePath: string,
  ) {
    super(cause.message, {cause});
  }
}

// Only a loader of the file itself can retry it as ESM. For the code that asked
// for the file, the load has failed.
export function callFromUserCode<T>(load: () => T): T {
  try {
    return load();
  } catch (error) {
    throw error instanceof CjsParseError
      ? createRequireEsmError(error.modulePath)
      : error;
  }
}

// Shared by the test files a worker runs. Packages such as `debug` try to
// require an optional dependency in every one of them, and when that is an ES
// module, V8 formats the stack of the error it throws, which loads the source
// map of each file on it.
const rejectedEsmSources = new Map<string, string>();

interface ProbedWrapper {
  scriptSource: string;
  wrapper: ModuleWrapper;
}

export interface ModuleExecutorOptions {
  resolution: Resolution;
  transformCache: TransformCache;
  environment: JestEnvironment;
  config: Config.ProjectConfig;
  testPath: string;
  requireBuilder: RequireBuilder;
  testMainModule: TestMainModule;
  jestGlobals: JestGlobals;
  dynamicImport: (
    specifier: string,
    identifier: string,
    context: VMContext,
    importAttributes?: ImportAttributes,
    phase?: string,
  ) => Promise<VMModule>;
}

export class ModuleExecutor {
  private static nextRuntimeId = 1;
  private readonly runtimeId = ModuleExecutor.nextRuntimeId++;
  readonly injectedModuleParameters: ReadonlyArray<string>;
  private readonly jestOnlyModuleParameters: ReadonlyArray<string>;

  private readonly resolution: Resolution;
  private readonly transformCache: TransformCache;
  private readonly environment: JestEnvironment;
  private readonly config: Config.ProjectConfig;
  private readonly testPath: string;
  private readonly requireBuilder: RequireBuilder;
  private readonly testMainModule: TestMainModule;
  private readonly jestGlobals: JestGlobals;
  private readonly dynamicImport: ModuleExecutorOptions['dynamicImport'];
  private currentlyExecutingManualMock: string | null = null;
  // What `containsModuleSyntax` compiled, kept until the file executes, so
  // a probed file compiles once.
  private readonly probedWrappers = new Map<string, ProbedWrapper>();

  constructor(options: ModuleExecutorOptions) {
    this.resolution = options.resolution;
    this.transformCache = options.transformCache;
    this.environment = options.environment;
    this.config = options.config;
    this.testPath = options.testPath;
    this.requireBuilder = options.requireBuilder;
    this.testMainModule = options.testMainModule;
    this.jestGlobals = options.jestGlobals;
    this.dynamicImport = options.dynamicImport;
    this.jestOnlyModuleParameters = [
      this.config.injectGlobals ? 'jest' : undefined,
      ...this.config.sandboxInjectedGlobals,
    ].filter(isNonNullable);
    this.injectedModuleParameters = [
      ...NODE_MODULE_PARAMETERS,
      ...this.jestOnlyModuleParameters,
    ];
  }

  getCurrentlyExecutingManualMock(): string | null {
    return this.currentlyExecutingManualMock;
  }

  exec(
    localModule: InitialModule,
    options: TransformOptions | undefined,
    moduleRegistry: ModuleRegistry,
    from: string | null,
    moduleName: string | undefined,
  ): ExecResult {
    if (!this.environment.global) {
      return 'env-disposed';
    }

    const module = localModule as Module;

    const filename = module.filename;
    const origCurrExecutingManualMock = this.currentlyExecutingManualMock;
    this.currentlyExecutingManualMock = filename;

    try {
      module.children = [];

      const parent = moduleRegistry.get(from || '') as Module | undefined;
      module.parent = parent ?? null;
      const modulePaths = this.resolution.getModulePaths(module.path);
      const globalPaths = this.resolution.getGlobalPaths(moduleName);
      module.paths = [...modulePaths, ...globalPaths];

      Object.defineProperty(module, 'require', {
        value: this.requireBuilder.for(localModule, options),
      });

      const transformedCode = this.transformCache.transform(filename, options);

      const compiledFunction = this.compile(
        transformedCode,
        filename,
        options?.isInternalModule ?? false,
      );
      if (compiledFunction === null) {
        return 'env-disposed';
      }

      const sandboxGlobals =
        this.config.sandboxInjectedGlobals.map<Global.Global>(
          globalVariable => {
            if (this.environment.global[globalVariable]) {
              return this.environment.global[globalVariable];
            }

            throw new Error(
              `You have requested '${globalVariable}' as a global variable, but it was not present. Please check your config or your global environment.`,
            );
          },
        );

      // Positional, so this has to line up with
      // `injectedModuleParameters` name for name.
      const injectedModuleArguments: InjectedModuleArguments = this.config
        .injectGlobals
        ? [this.jestGlobals.jestObjectFor(filename), ...sandboxGlobals]
        : sandboxGlobals;

      if (!this.testMainModule.current && filename === this.testPath) {
        this.testMainModule.current = module;
      }

      Object.defineProperty(module, 'main', {
        enumerable: true,
        value: this.testMainModule.current,
      });

      try {
        compiledFunction.call(
          module.exports,
          module, // module object
          module.exports, // module exports
          module.require, // require implementation
          module.path, // __dirname
          module.filename, // __filename
          ...injectedModuleArguments,
        );
      } catch (error: any) {
        this.handleExecutionError(error, module);
      }
    } finally {
      this.currentlyExecutingManualMock = origCurrExecutingManualMock;
    }

    return 'loaded';
  }

  // Whether `scriptSource` only compiles as an ES module, decided as Node
  // does for a file without an ESM marker.
  containsModuleSyntax(scriptSource: string, filename: string): boolean {
    const vmContext = this.environment.getVmContext();

    if (vmContext == null) {
      return false;
    }

    try {
      this.probedWrappers.set(filename, {
        scriptSource,
        wrapper: this.compileWrapper(scriptSource, filename, vmContext, false),
      });
      return false;
    } catch (error) {
      return this.isEsmSyntaxError(error, scriptSource, vmContext);
    }
  }

  clear(): void {
    this.probedWrappers.clear();
  }

  private isEsmSyntaxError(
    error: unknown,
    scriptSource: string,
    vmContext: VMContext,
  ): boolean {
    if (!this.redeclaresJestOnlyParameter(error)) {
      return isEsmSyntaxError(error, scriptSource, vmContext);
    }
    // V8 reports the redeclaration first, and Node's wrapper does not have
    // that parameter, so the error Node's rule judges is the next one.
    try {
      compileFunction(scriptSource, NODE_MODULE_PARAMETERS, {
        parsingContext: vmContext,
      });
      return false;
    } catch (nodeWrapperError) {
      return isEsmSyntaxError(nodeWrapperError, scriptSource, vmContext);
    }
  }

  private redeclaresJestOnlyParameter(error: unknown): boolean {
    return (
      isError(error) &&
      error.name === 'SyntaxError' &&
      this.jestOnlyModuleParameters.some(
        name =>
          error.message === `Identifier '${name}' has already been declared`,
      )
    );
  }

  private compile(
    scriptSource: string,
    filename: string,
    isInternalModule: boolean,
  ): ModuleWrapper | null {
    const vmContext = this.environment.getVmContext();

    if (vmContext == null) {
      return null;
    }

    const probed = this.probedWrappers.get(filename);
    if (probed) {
      this.probedWrappers.delete(filename);
      if (!isInternalModule && probed.scriptSource === scriptSource) {
        return probed.wrapper;
      }
    }

    if (rejectedEsmSources.has(filename)) {
      if (
        rejectedEsmSources.get(filename) === scriptSource &&
        !this.resolution.isExplicitlyCommonjs(filename)
      ) {
        throw createRequireEsmError(filename);
      }
      rejectedEsmSources.delete(filename);
    }

    try {
      return this.compileWrapper(
        scriptSource,
        filename,
        vmContext,
        isInternalModule,
      );
    } catch (error: any) {
      if (!this.isEsmSyntaxError(error, scriptSource, vmContext)) {
        throw handlePotentialSyntaxError(error);
      }
      if (runtimeSupportsVmModules) {
        throw new CjsParseError(error, filename);
      }
      // Nothing can load the file as an ES module without vm modules.
      if (this.resolution.isExplicitlyCommonjs(filename)) {
        throw handlePotentialSyntaxError(error);
      }
      rejectedEsmSources.set(filename, scriptSource);
      throw createRequireEsmError(filename);
    }
  }

  private compileWrapper(
    scriptSource: string,
    filename: string,
    vmContext: VMContext,
    isInternalModule: boolean,
  ): ModuleWrapper {
    const scriptFilename = this.resolution.isCoreModule(filename)
      ? `jest-nodejs-core-${filename}`
      : filename;
    // Append a per-runtime comment to internal module sources so V8's isolate
    // compilation cache does not share a single SharedFunctionInfo across test
    // VM contexts (see https://github.com/jestjs/jest/issues/16523), while
    // keeping stack trace filenames unaltered.
    const compiledSource = isInternalModule
      ? `${scriptSource}\n//# jest-internal-runtime-${this.runtimeId}`
      : scriptSource;
    return compileFunction(compiledSource, this.injectedModuleParameters, {
      filename: scriptFilename,
      importModuleDynamically: this.getDynamicImport(
        scriptSource,
        scriptFilename,
        vmContext,
        isInternalModule,
      ),
      parsingContext: vmContext,
    }) as ModuleWrapper;
  }

  // With vm modules enabled, V8 can't reuse the compiled code of a file that has
  // this callback, so every test file would compile all of Jest again. User code
  // always gets it, because code it runs from a string can import too.
  private getDynamicImport(
    scriptSource: string,
    scriptFilename: string,
    vmContext: VMContext,
    isInternalModule: boolean,
  ): CompileFunctionOptions['importModuleDynamically'] {
    if (
      runtimeSupportsVmModules &&
      isInternalModule &&
      !scriptSource.includes('import')
    ) {
      return undefined;
    }

    // The fourth argument (the import phase) is missing from
    // @types/node@22's callback type - hence the rest parameter.
    return async (
      specifier,
      _function,
      importAttributes,
      ...rest: Array<unknown>
    ) => {
      invariant(
        runtimeSupportsVmModules,
        'You need to run with a version of node that supports ES Modules in the VM API. See https://jestjs.io/docs/ecmascript-modules',
      );
      return this.dynamicImport(
        specifier,
        scriptFilename,
        vmContext,
        importAttributes as ImportAttributes | undefined,
        rest[0] as string | undefined,
      );
    };
  }

  private handleExecutionError(error: Error, module: Module): never {
    const moduleNotFoundError = Resolver.tryCastModuleNotFoundError(error);
    if (moduleNotFoundError) {
      if (!moduleNotFoundError.requireStack) {
        moduleNotFoundError.requireStack = [module.filename || module.id];

        for (let cursor = module.parent; cursor; cursor = cursor.parent) {
          moduleNotFoundError.requireStack.push(cursor.filename || cursor.id);
        }

        moduleNotFoundError.buildMessage(this.config.rootDir);
      }
      throw moduleNotFoundError;
    }

    throw error;
  }
}
