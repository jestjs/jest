/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';

export default function printTestPaths(
  testPaths: Array<string>,
  {json, outputFile}: Config.GlobalConfig,
): void {
  const output = json ? JSON.stringify(testPaths) : testPaths.join('\n');

  if (outputFile) {
    fs.writeFileSync(path.resolve(process.cwd(), outputFile), output, 'utf8');
  } else {
    // eslint-disable-next-line no-console
    console.log(output);
  }
}
