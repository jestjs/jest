/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';
import type {Config} from '@jest/types';

export default function printDisplayName(
  config: Pick<Config.ProjectConfig, 'displayName'>,
): string {
  const {displayName} = config;
  if (!displayName) {
    return '';
  }

  const white = chalk.reset.inverse.white;
  const {name, color} = displayName;
  const chosenColor = chalk.reset.inverse[color] ?? white;
  return chalk.supportsColor ? chosenColor(` ${name} `) : name;
}
