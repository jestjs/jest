/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import nativeModule from 'node:module';
import * as path from 'node:path';
import {URL, fileURLToPath} from 'node:url';
import type {JestEnvironment} from '@jest/environment';
import Resolver from 'jest-resolve';
import {protectProperties} from 'jest-util';
import {createOutsideJestVmPath} from '../helpers';
import type {ModuleRegistries} from './ModuleRegistries';
import type {Resolution} from './Resolution';
import type {TestMainModule} from './TestMainModule';
import type {TransformOptions} from './TransformCache';
import {type InitialModule, createInitialModule} from './moduleTypes';

// Node hands every string with a `file:` scheme to the URL parser, which
// matches the scheme case-insensitively and normalizes missing slashes and a
// `localhost` authority away.
const fileUrlSchemeRegex = /^file:/i;

export const JEST_RESOLVE_OUTSIDE_VM_OPTION = Symbol.for(
  'jest-resolve-outside-vm-option',
);

export type ResolveOptions = Parameters<typeof require.resolve>[1] & {
  [JEST_RESOLVE_OUTSIDE_VM_OPTION]?: true;
};

export interface RequireBuilderOptions {
  resolution: Resolution;
  registries: ModuleRegistries;
  testMainModule: TestMainModule;
  requireDispatch: (from: string, moduleName: string) => unknown;
  requireInternal: (from: string, moduleName: string) => unknown;
}

export class RequireBuilder {
  private readonly resolution: Resolution;
  private readonly registries: ModuleRegistries;
  private readonly testMainModule: TestMainModule;
  private readonly requireDispatch: (
    from: string,
    moduleName: string,
  ) => unknown;
  private readonly requireInternal: (
    from: string,
    moduleName: string,
  ) => unknown;

  constructor(options: RequireBuilderOptions) {
    this.resolution = options.resolution;
    this.registries = options.registries;
    this.testMainModule = options.testMainModule;
    this.requireDispatch = options.requireDispatch;
    this.requireInternal = options.requireInternal;
  }

  for(
    from: InitialModule,
    options: TransformOptions | undefined,
  ): NodeJS.Require {
    const isInternal = options?.isInternalModule ?? false;
    const resolveImpl = (
      moduleName: string,
      resolveOptions?: ResolveOptions,
    ) => {
      const resolved = this.resolve(
        from.filename,
        moduleName,
        isInternal,
        resolveOptions,
      );
      if (isInternal && resolveOptions?.[JEST_RESOLVE_OUTSIDE_VM_OPTION]) {
        return createOutsideJestVmPath(resolved);
      }
      return resolved;
    };
    resolveImpl.paths = (moduleName: string) =>
      this.resolvePaths(from.filename, moduleName);

    const moduleRequire = (
      isInternal
        ? (moduleName: string) =>
            this.requireInternal(from.filename, moduleName)
        : (moduleName: string) =>
            this.requireDispatch(from.filename, moduleName)
    ) as NodeJS.Require;
    moduleRequire.extensions = Object.create(null);
    moduleRequire.resolve = resolveImpl;
    moduleRequire.cache = this.registries.getRequireCacheProxy();

    // A getter, not a snapshot: the test file's own require object is built
    // before the executor assigns the main module, so a captured value would
    // leave the entry point's require.main null.
    Object.defineProperty(moduleRequire, 'main', {
      enumerable: true,
      get: () => this.testMainModule.current,
    });

    return moduleRequire;
  }

  forFilename(filename: string): NodeJS.Require {
    return this.for(createInitialModule(filename), undefined);
  }

  private resolve(
    from: string,
    moduleName: string | undefined,
    isInternal: boolean,
    options: ResolveOptions = {},
  ): string {
    if (moduleName == null) {
      throw new Error(
        'The first argument to require.resolve must be a string. Received null or undefined.',
      );
    }

    if (path.isAbsolute(moduleName)) {
      const module = this.resolution.resolveCjsFromDirIfExists(
        moduleName,
        moduleName,
        [],
        isInternal,
      );
      if (module) {
        return module;
      }
    } else if (
      options.paths &&
      (options.paths.length > 0 || !this.resolution.isCoreModule(moduleName))
    ) {
      const module = this.resolution.resolveCjsStub(
        from,
        moduleName,
        isInternal,
      );

      if (module) {
        return module;
      }

      for (const searchPath of options.paths) {
        const absolutePath = path.resolve(from, '..', searchPath);

        // required to also resolve files without leading './' directly in the path
        const module = this.resolution.resolveCjsFromDirIfExists(
          absolutePath,
          moduleName,
          [absolutePath],
          isInternal,
        );

        if (module) {
          return module;
        }
      }

      throw new Resolver.ModuleNotFoundError(
        `Cannot resolve module '${moduleName}' from paths ['${options.paths.join(
          "', '",
        )}'] from ${from}`,
      );
    }

    try {
      return isInternal
        ? this.resolution.resolveInternal(from, moduleName)
        : this.resolution.resolveCjs(from, moduleName);
    } catch (error) {
      const module = this.resolution.getCjsMockModule(from, moduleName);
      if (module) {
        return module;
      }
      throw error;
    }
  }

  private resolvePaths(
    from: string,
    moduleName: string | undefined,
  ): Array<string> | null {
    if (moduleName == null) {
      throw new Error(
        'The first argument to require.resolve.paths must be a string. Received null or undefined.',
      );
    }
    if (moduleName.length === 0) {
      throw new Error(
        'The first argument to require.resolve.paths must not be the empty string.',
      );
    }

    const fromDir = path.resolve(from, '..');
    if (moduleName[0] === '.') {
      return [fromDir];
    }
    if (this.resolution.isCoreModule(moduleName)) {
      return null;
    }
    const modulePaths = this.resolution.getModulePaths(fromDir);
    const globalPaths = this.resolution.getGlobalPaths(moduleName);
    return [...modulePaths, ...globalPaths];
  }
}

export interface CoreModuleProviderOptions {
  resolution: Resolution;
  environment: JestEnvironment;
  requireBuilder: RequireBuilder;
}

export class CoreModuleProvider {
  private mockedModuleClass?: typeof nativeModule.Module;
  private readonly resolution: Resolution;
  private readonly environment: JestEnvironment;
  private readonly requireBuilder: RequireBuilder;

  constructor(options: CoreModuleProviderOptions) {
    this.resolution = options.resolution;
    this.environment = options.environment;
    this.requireBuilder = options.requireBuilder;
  }

  require(moduleName: string, isRequireActual = false): unknown {
    const moduleWithoutNodePrefix =
      this.resolution.normalizeCoreModuleSpecifier(moduleName);

    if (moduleWithoutNodePrefix === 'process') {
      return this.environment.global.process;
    }

    if (moduleWithoutNodePrefix === 'module') {
      return this.getMockedModuleClass();
    }

    // `timers/promises` is built on Node's internal timers, so it never goes
    // through the globals fake timers replace. Hand out the faked module
    // instead, unless the test explicitly asked for the real one.
    if (moduleWithoutNodePrefix === 'timers/promises' && !isRequireActual) {
      // Environments can lack modern fake timers, or bring an
      // `@jest/fake-timers` version without `timersPromises`.
      const timersPromises = this.environment.fakeTimersModern?.timersPromises;

      if (timersPromises !== undefined) {
        // The real module is protected below, so the faked one is too: tests
        // are free to assign it to a global.
        protectProperties(timersPromises);
        return timersPromises;
      }
    }

    const coreModule = require(moduleName);
    protectProperties(coreModule);
    return coreModule;
  }

  private getMockedModuleClass(): typeof nativeModule.Module {
    if (this.mockedModuleClass) {
      return this.mockedModuleClass;
    }

    const createRequire = (modulePath: string | URL) => {
      const filename =
        typeof modulePath === 'string'
          ? fileUrlSchemeRegex.test(modulePath)
            ? fileURLToPath(new URL(modulePath))
            : modulePath
          : fileURLToPath(modulePath);

      if (!path.isAbsolute(filename)) {
        const error: NodeJS.ErrnoException = new TypeError(
          `The argument 'filename' must be a file URL object, file URL string, or absolute path string. Received '${filename}'`,
        );
        error.code = 'ERR_INVALID_ARG_TYPE';
        throw error;
      }

      // Node uses a synthetic filename only for paths ending in a separator.
      const hasTrailingSeparator =
        filename.endsWith('/') || filename.endsWith(path.sep);
      return this.requireBuilder.forFilename(
        hasTrailingSeparator ? path.join(filename, 'noop.js') : filename,
      );
    };

    class Module extends nativeModule.Module {}

    for (const [key, value] of Object.entries(nativeModule.Module)) {
      // @ts-expect-error: no index signature
      Module[key] = value;
    }

    Module.Module = Module;

    if ('createRequire' in nativeModule) {
      Module.createRequire = createRequire;
    }
    if ('syncBuiltinESMExports' in nativeModule) {
      // cast since TS seems very confused about whether it exists or not
      (Module as any).syncBuiltinESMExports =
        // eslint-disable-next-line @typescript-eslint/no-empty-function
        function syncBuiltinESMExports() {};
    }

    // Customization hooks attach to the loader running Jest itself, never to
    // the sandboxed require/import test code uses - and they stay registered
    // for every later test file in the worker. Fail loudly instead.
    for (const hookRegistrar of ['register', 'registerHooks']) {
      if (hookRegistrar in nativeModule) {
        // @ts-expect-error: no index signature
        Module[hookRegistrar] = function throwHooksUnsupported() {
          throw new Error(
            `module.${hookRegistrar}() is not supported in Jest: the hooks would attach to the module loader running Jest itself, not to the sandboxed require/import used by test code, and would stay registered for every later test file in this worker. Use Jest's own customization points (transform, resolver, moduleNameMapper) instead.`,
          );
        };
      }
    }

    this.mockedModuleClass = Module;
    return Module;
  }

  reset(): void {
    this.mockedModuleClass = undefined;
  }
}
