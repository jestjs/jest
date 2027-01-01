/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {WriteStream} from 'node:tty';
import * as fs from 'graceful-fs';
import {type AggregatedResult, formatTestResults} from '@jest/test-result';
import type {Config} from '@jest/types';
import {tryRealpath} from 'jest-util';
import serializeToJSON from './serializeToJSON';

export const formatJSONResults = (results: AggregatedResult): string =>
  serializeToJSON(formatTestResults(results));

export default function writeJSONResults(
  results: AggregatedResult,
  outputFile: Config.GlobalConfig['outputFile'],
  outputStream: WriteStream,
): void {
  const output = `${formatJSONResults(results)}\n`;

  if (!outputFile) {
    process.stdout.write(output);
    return;
  }

  const cwd = tryRealpath(process.cwd());
  const filePath = path.resolve(cwd, outputFile);

  fs.writeFileSync(filePath, output);
  outputStream.write(
    `Test results written to: ${path.relative(cwd, filePath)}\n`,
  );
}
