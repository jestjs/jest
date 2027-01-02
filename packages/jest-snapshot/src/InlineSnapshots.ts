/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {writeFileSync} from 'graceful-fs';
import {isError} from 'jest-util';
import formatWithPrettier, {type Prettier} from './formatWithPrettier';
import type {InlineSnapshot} from './types';
import {groupSnapshotsByFile, processInlineSnapshotsWithBabel} from './utils';

// Loads prettier only when inline snapshots are written: this module loads in
// every test process. Resolving outside the VM keeps the require native, which
// also exempts it from the runtime's between-tests require gate at
// snapshot-save time.
// Returns undefined if prettier is not installed.
function loadPrettier(prettierPath: string): Prettier | undefined {
  let prettier: Prettier;
  try {
    prettier = require(
      /*webpackIgnore: true*/
      require.resolve(prettierPath, {
        [Symbol.for('jest-resolve-outside-vm-option')]: true,
      }),
    );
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

  return prettier;
}

export async function saveInlineSnapshots(
  snapshots: Array<InlineSnapshot>,
  rootDir: string,
  prettierPath: string | null,
): Promise<void> {
  const prettier = prettierPath ? loadPrettier(prettierPath) : undefined;
  const snapshotsByFile = groupSnapshotsByFile(snapshots);

  for (const [sourceFilePath, fileSnapshots] of Object.entries(
    snapshotsByFile,
  )) {
    const {sourceFileWithSnapshots, snapshotMatcherNames, sourceFile} =
      processInlineSnapshotsWithBabel(fileSnapshots, sourceFilePath, rootDir);

    const newSourceFile = prettier
      ? await formatWithPrettier(
          prettier,
          sourceFilePath,
          sourceFileWithSnapshots,
          snapshotMatcherNames,
        )
      : sourceFileWithSnapshots;

    if (newSourceFile !== sourceFile) {
      writeFileSync(sourceFilePath, newSourceFile);
    }
  }
}
