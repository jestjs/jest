/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {isAbsolute} from 'path';
import {inspect} from 'util';
import chalk from 'chalk';
import interopRequireDefault from './interopRequireDefault';

export type MockResolver = {
  /**
   * Resolves from `modulePath` to the absolute path of its manual mock. Returns
   * `null`, or `modulePath` itself, for a module that has no manual mock.
   */
  resolveMockPath(modulePath: string): string | null;
  /**
   * Resolves from `mockPath` to the module it mocks: an absolute path, or the
   * name of a Node module. Returns `null`, or `mockPath` itself, for a file that
   * is not a manual mock.
   */
  resolveModulePath(mockPath: string): string | null;
  /** Example module path, used for preflight consistency check of the implementation above. */
  modulePathForConsistencyCheck: string;
};

const cache = new Map<string, MockResolver>();

export default function loadMockResolver(resolverPath: string): MockResolver {
  const cached = cache.get(resolverPath);
  if (cached) {
    return cached;
  }

  const custom: MockResolver = interopRequireDefault(
    require(resolverPath),
  ).default;

  const keys: Array<[keyof MockResolver, string]> = [
    ['resolveMockPath', 'function'],
    ['resolveModulePath', 'function'],
    ['modulePathForConsistencyCheck', 'string'],
  ];
  for (const [propName, requiredType] of keys) {
    if (typeof custom[propName] !== requiredType) {
      throw new TypeError(mustImplement(propName, requiredType));
    }
  }

  const resolve = (
    functionName: 'resolveMockPath' | 'resolveModulePath',
    filePath: string,
  ): string | null => {
    let result: unknown;
    try {
      result = custom[functionName](filePath);
    } catch (error) {
      throw new Error(
        `${chalk.bold(
          `Custom mock resolver ${resolverPath} threw an error in ${functionName}('${filePath}')`,
        )}\n  ${error}`,
        {cause: error},
      );
    }

    // A resolver that replaces part of the path returns other paths as is, and
    // a module must not become its own mock.
    if (result == null || result === filePath) {
      return null;
    }

    const canBeName = functionName === 'resolveModulePath';
    const isRelative = (value: string) =>
      // The name of a Node module cannot start with a dot.
      canBeName ? /^(?:\.|$)/.test(value) : !isAbsolute(value);
    if (
      typeof result !== 'string' ||
      // `modulePathForConsistencyCheck` can be relative, as in `snapshotResolver`.
      (isAbsolute(filePath) && isRelative(result))
    ) {
      throw new TypeError(
        chalk.bold(
          `Custom mock resolver ${resolverPath} must return an absolute path${canBeName ? ', the name of a Node module' : ''} or null from ${functionName}('${filePath}'), but it returned ${inspect(result)}`,
        ),
      );
    }
    return result;
  };

  const resolver: MockResolver = {
    modulePathForConsistencyCheck: custom.modulePathForConsistencyCheck,
    resolveMockPath: modulePath => resolve('resolveMockPath', modulePath),
    // Jest looks up the mocks of built-in modules without the `node:` prefix.
    resolveModulePath: mockPath =>
      resolve('resolveModulePath', mockPath)?.replace(/^node:/, '') ?? null,
  };

  verifyConsistentTransformations(resolver);

  cache.set(resolverPath, resolver);
  return resolver;
}

function mustImplement(propName: string, requiredType: string) {
  return `${chalk.bold(
    `Custom mock resolver must implement a \`${propName}\` as a ${requiredType}.`,
  )}\nDocumentation: https://jestjs.io/docs/configuration#mockresolver-string`;
}

function verifyConsistentTransformations(custom: MockResolver) {
  const modulePath = custom.modulePathForConsistencyCheck;
  const mockPath = custom.resolveMockPath(modulePath);
  const resolvedModulePath =
    mockPath === null ? null : custom.resolveModulePath(mockPath);
  const expected = inspect(modulePath);
  if (resolvedModulePath !== modulePath) {
    throw new Error(
      chalk.bold(
        `Custom mock resolver functions must transform paths consistently, i.e. expects resolveModulePath(resolveMockPath(${expected})) === ${expected}, but received ${inspect(resolvedModulePath)}`,
      ),
    );
  }
}
