/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';

/**
 * For `beforeExit`. A pending promise does not keep the process alive, so Node
 * would end an unfinished run with exit code 0.
 */
export default function reportUnfinishedRun(): void {
  process.exitCode ||= 1;
  console.error(
    chalk.red(
      'Jest: The process ended before the test run finished. Jest was still waiting for a promise, for example from a custom reporter, `globalSetup` or `globalTeardown`.',
    ),
  );
}
