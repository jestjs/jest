/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import exit from 'exit-x';
import type {AggregatedResult} from '@jest/test-result';
import type {Config} from '@jest/types';

const EXIT_DELAY_AFTER_WARNING = 10_000;

export default function readResultsAndExit(
  result: AggregatedResult | null,
  globalConfig: Config.GlobalConfig,
  ownsProcess: boolean,
): void {
  const code = !result || result.success ? 0 : globalConfig.testFailureExitCode;

  // Only exit if needed
  process.on('exit', () => {
    if (typeof code === 'number' && code !== 0) {
      process.exitCode = code;
    }
  });

  if (globalConfig.forceExit) {
    if (!globalConfig.detectOpenHandles) {
      console.warn(
        `${chalk.bold(
          'Force exiting Jest: ',
        )}Have you considered using \`--detectOpenHandles\` to detect ` +
          'async operations that kept running after all tests finished?',
      );
    }

    exit(code);
  } else if (
    !globalConfig.detectOpenHandles &&
    globalConfig.openHandlesTimeout !== 0
  ) {
    const timeout = globalConfig.openHandlesTimeout;
    setTimeout(() => {
      console.warn(
        chalk.yellow.bold(
          `Jest did not exit ${
            timeout === 1000 ? 'one second' : `${timeout / 1000} seconds`
          } after the test run has completed.\n\n'`,
        ) +
          chalk.yellow(
            'This usually means that there are asynchronous operations that ' +
              "weren't stopped in your tests. Consider running Jest with " +
              '`--detectOpenHandles` to troubleshoot this issue.',
          ),
      );

      // Callers of `run()` may go on with other work in the same process.
      if (ownsProcess) {
        setTimeout(() => {
          // Errors after the run set `process.exitCode`.
          const exitCode = code || Number(process.exitCode) || 0;
          console.warn(
            chalk.yellow(
              `\nJest is exiting with code ${exitCode} because the process was still running ${
                EXIT_DELAY_AFTER_WARNING / 1000
              } seconds later. Use \`--openHandlesTimeout=0\` to keep waiting.`,
            ),
          );
          exit(exitCode);
        }, EXIT_DELAY_AFTER_WARNING).unref();
      }
    }, timeout).unref();
  }
}
