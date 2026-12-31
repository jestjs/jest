/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import tempy from 'tempy';
import {tryRealpath} from 'jest-util';
import {extractSummary, writeFiles} from '../Utils';
import runJest from '../runJest';

it('testMatch should able to match file with cjs and mjs extension', () => {
  const result = runJest('test-match');
  expect(result.exitCode).toBe(0);
  const {summary} = extractSummary(result.stderr);
  expect(summary).toMatchSnapshot();
});

it('treats <rootDir> as a literal path in testMatch', async () => {
  await tempy.directory.task(dir => {
    const rootDir = path.join(dir, '.work', '(app)', '[project]');
    const pattern = '<rootDir>/unused/../src/**/*.spec.js'.replaceAll(
      '/',
      path.sep,
    );
    writeFiles(rootDir, {
      'package.json': JSON.stringify({
        jest: {testMatch: [pattern, '!<rootDir>/src/generated/**']},
      }),
      'src/example.spec.js': '',
      'src/generated/skip.spec.js': '',
      'src/other.test.js': '',
    });

    const {exitCode, stdout} = runJest(rootDir, ['--listTests', '--runInBand']);
    expect(exitCode).toBe(0);
    const testPath = path.join(rootDir, 'src', 'example.spec.js');
    expect(stdout).toBe(tryRealpath(testPath));
  });
});
