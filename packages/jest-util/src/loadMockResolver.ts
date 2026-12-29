/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import interopRequireDefault from './interopRequireDefault';

export type MockResolver = {
  /** Resolves from `modulePath` to the path of its manual mock. */
  resolveMockPath(modulePath: string): string | null;
  /**
   * Resolves from `mockPath` to the module it mocks: an absolute path, or the
   * name of a Node module. Returns `null` for a file that is not a manual mock.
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

  const resolver: MockResolver = {
    modulePathForConsistencyCheck: custom.modulePathForConsistencyCheck,
    resolveMockPath: modulePath => {
      const mockPath = custom.resolveMockPath(modulePath);
      // A resolver that replaces part of the path returns other paths as is,
      // and a module must not become its own mock.
      return mockPath === modulePath ? null : (mockPath ?? null);
    },
    resolveModulePath: mockPath => custom.resolveModulePath(mockPath) ?? null,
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
  if (resolvedModulePath !== modulePath) {
    throw new Error(
      chalk.bold(
        `Custom mock resolver functions must transform paths consistently, i.e. expects resolveModulePath(resolveMockPath('${modulePath}')) === ${resolvedModulePath}`,
      ),
    );
  }
}
