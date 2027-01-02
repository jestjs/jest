/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import chalk from 'chalk';
import type {ImportDurations} from '@jest/test-result';
import {pluralize} from 'jest-util';

const LIMIT = 10;
const COLUMN_WIDTH = 11;

const formatCell = (text: string) => text.padStart(COLUMN_WIDTH);
const formatDuration = (milliseconds: number) =>
  formatCell(`${(milliseconds / 1000).toFixed(3)} s`);

/** Lists the modules that took the longest to load, over all test files. */
export default function getSlowestImports(
  importDurations: ImportDurations,
  rootDir: string,
): string {
  const imports = Object.entries(importDurations).sort(
    ([, a], [, b]) => b.totalTime - a.totalTime,
  );
  const slowest = imports.slice(0, LIMIT);

  return [
    `${chalk.bold('Slowest imports')}${chalk.dim(
      ` (${slowest.length} of ${pluralize('module', imports.length)}, summed over all test files)`,
    )}`,
    chalk.dim(`${['Total', 'Self', 'Loads'].map(formatCell).join('')}  Module`),
    ...slowest.map(
      ([modulePath, {count, selfTime, totalTime}]) =>
        `${formatDuration(totalTime)}${formatDuration(selfTime)}${formatCell(String(count))}  ${path.relative(rootDir, modulePath)}`,
    ),
  ].join('\n');
}
