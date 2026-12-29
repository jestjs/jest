/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import runJest from '../runJest';

const DIR = path.resolve(__dirname, '../cli-arguments');

test.each([
  {args: ['--help'], message: 'Usage: '},
  {args: ['-h'], message: 'Usage: '},
  {args: ['help'], message: 'Usage: '},
  {args: ['--version'], message: '-dev'},
])('prints something for $args', ({args, message}) => {
  const {exitCode, stdout} = runJest(DIR, args);

  expect(stdout).toContain(message);
  expect(exitCode).toBe(0);
});

test.each([
  {args: ['--config'], message: 'The --config option requires a value.'},
  {
    args: ['--coverageProvider=other'],
    message: 'The --coverageProvider option must be one of: babel, v8.',
  },
  {
    args: ['--runInBand', '--maxWorkers=2'],
    message: 'Both --runInBand and --maxWorkers were specified',
  },
])('explains what is wrong with $args', ({args, message}) => {
  const {exitCode, stderr} = runJest(DIR, args);

  expect(stderr).toContain(message);
  expect(exitCode).toBe(1);
});
