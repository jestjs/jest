/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {basename, dirname, join, posix, resolve} from 'node:path';
import chalk from 'chalk';
import {DOT_EXTENSION} from '@jest/snapshot-utils';
import type {Config} from '@jest/types';

export type SnapshotResolver = {
  /** Resolves from `testPath` to snapshot path. */
  resolveSnapshotPath(testPath: string, snapshotExtension?: string): string;
  /** Resolves from `snapshotPath` to test path. */
  resolveTestPath(snapshotPath: string, snapshotExtension?: string): string;
  /** Example test path, used for preflight consistency check of the implementation above. */
  testPathForConsistencyCheck: string;
};

export const isSnapshotPath = (path: string): boolean =>
  path.endsWith(DOT_EXTENSION);

const cache = new Map<string, SnapshotResolver>();

export const buildSnapshotResolver = async (
  config: Config.ProjectConfig,
): Promise<SnapshotResolver> => {
  const cacheKey = `${config.id}\0${config.snapshotResolver ?? ''}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const resolver = await createSnapshotResolver(config);

  cache.set(cacheKey, resolver);
  return resolver;
};

function createDefaultSnapshotResolver(): SnapshotResolver {
  return {
    resolveSnapshotPath: (testPath: string) =>
      join(
        join(dirname(testPath), '__snapshots__'),
        basename(testPath) + DOT_EXTENSION,
      ),

    resolveTestPath: (snapshotPath: string) =>
      resolve(
        dirname(snapshotPath),
        '..',
        basename(snapshotPath, DOT_EXTENSION),
      ),

    testPathForConsistencyCheck: posix.join(
      'consistency_check',
      '__tests__',
      'example.test.js',
    ),
  };
}

async function createSnapshotResolver(
  config: Config.ProjectConfig,
): Promise<SnapshotResolver> {
  if (typeof config.snapshotResolver !== 'string') {
    return createDefaultSnapshotResolver();
  }

  // Load the transformer outside the test VM so it can import native ESM.
  const {createTranspilingRequire} = require(
    require.resolve('@jest/transform', {
      [Symbol.for('jest-resolve-outside-vm-option')]: true,
    }),
  ) as typeof import('@jest/transform');
  const localRequire = await createTranspilingRequire(config);
  const custom = await localRequire<SnapshotResolver>(
    config.snapshotResolver,
    true,
  );

  const keys: Array<[keyof SnapshotResolver, string]> = [
    ['resolveSnapshotPath', 'function'],
    ['resolveTestPath', 'function'],
    ['testPathForConsistencyCheck', 'string'],
  ];
  for (const [propName, requiredType] of keys) {
    if (typeof custom[propName] !== requiredType) {
      throw new TypeError(mustImplement(propName, requiredType));
    }
  }

  const customResolver: SnapshotResolver = {
    resolveSnapshotPath: (testPath: string) =>
      custom.resolveSnapshotPath(testPath, DOT_EXTENSION),
    resolveTestPath: (snapshotPath: string) =>
      custom.resolveTestPath(snapshotPath, DOT_EXTENSION),
    testPathForConsistencyCheck: custom.testPathForConsistencyCheck,
  };

  verifyConsistentTransformations(customResolver);

  return customResolver;
}

function mustImplement(propName: string, requiredType: string) {
  return `${chalk.bold(
    `Custom snapshot resolver must implement a \`${propName}\` as a ${requiredType}.`,
  )}\nDocumentation: https://jestjs.io/docs/configuration#snapshotresolver-string`;
}

function verifyConsistentTransformations(custom: SnapshotResolver) {
  const resolvedSnapshotPath = custom.resolveSnapshotPath(
    custom.testPathForConsistencyCheck,
  );
  const resolvedTestPath = custom.resolveTestPath(resolvedSnapshotPath);
  if (resolvedTestPath !== custom.testPathForConsistencyCheck) {
    throw new Error(
      chalk.bold(
        `Custom snapshot resolver functions must transform paths consistently, i.e. expects resolveTestPath(resolveSnapshotPath('${custom.testPathForConsistencyCheck}')) === ${resolvedTestPath}`,
      ),
    );
  }
}
