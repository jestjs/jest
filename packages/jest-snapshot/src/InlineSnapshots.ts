/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {writeFileSync} from 'graceful-fs';
import {isError} from 'jest-util';
import type {InlineSnapshot} from './types';
import {groupSnapshotsByFile, processInlineSnapshotsWithBabel} from './utils';

type WorkerFn = (
  prettierPath: string,
  filepath: string,
  sourceFileWithSnapshots: string,
  snapshotMatcherNames: Array<string>,
) => string;

const cachedWorkers = new Map<string, WorkerFn>();

// Loads prettier and synckit only when inline snapshots are written: this
// module loads in every test process. Resolving outside the VM keeps the
// require native, which also exempts it from the runtime's between-tests
// require gate at snapshot-save time.
function requireOutsideVm<T>(moduleName: string): T {
  return require(
    require.resolve(moduleName, {
      [Symbol.for('jest-resolve-outside-vm-option')]: true,
    }),
  );
}

// Returns undefined if prettier is not installed.
function getPrettierWorker(prettierPath: string): WorkerFn | undefined {
  let workerFn = cachedWorkers.get(prettierPath);
  if (workerFn) {
    return workerFn;
  }

  let prettier: typeof import('prettier');
  try {
    prettier = requireOutsideVm(prettierPath);
  } catch (error) {
    if (
      isError(error) &&
      (error as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND'
    ) {
      return undefined;
    }
    throw error;
  }

  if (Number.parseInt(prettier.version, 10) < 3) {
    throw new Error(
      `Jest: Writing inline snapshots needs Prettier 3 or later, but found ${prettier.version}. ` +
        'Update Prettier, or set `prettierPath: null` to write them without Prettier.',
    );
  }

  const {createSyncFn} = requireOutsideVm<typeof import('synckit')>('synckit');
  workerFn = createSyncFn(
    require.resolve(/*webpackIgnore: true*/ './worker'),
  ) as WorkerFn;
  cachedWorkers.set(prettierPath, workerFn);
  return workerFn;
}

export function saveInlineSnapshots(
  snapshots: Array<InlineSnapshot>,
  rootDir: string,
  prettierPath: string | null,
): void {
  const workerFn = prettierPath ? getPrettierWorker(prettierPath) : undefined;
  const snapshotsByFile = groupSnapshotsByFile(snapshots);

  for (const [sourceFilePath, fileSnapshots] of Object.entries(
    snapshotsByFile,
  )) {
    const {sourceFileWithSnapshots, snapshotMatcherNames, sourceFile} =
      processInlineSnapshotsWithBabel(fileSnapshots, sourceFilePath, rootDir);

    let newSourceFile = sourceFileWithSnapshots;

    if (workerFn) {
      newSourceFile = workerFn(
        prettierPath!,
        sourceFilePath,
        sourceFileWithSnapshots,
        snapshotMatcherNames,
      );
    }

    if (newSourceFile !== sourceFile) {
      writeFileSync(sourceFilePath, newSourceFile);
    }
  }
}
