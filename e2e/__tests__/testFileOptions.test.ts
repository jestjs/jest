/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {json as runWithJson} from '../runJest';

const getStatuses = (args: Array<string>) => {
  const {json} = runWithJson('test-file-options', args);
  return Object.fromEntries(
    json.testResults.map(({assertionResults, name}) => [
      path.basename(name),
      assertionResults.map(({status, title}) => `${title}: ${status}`),
    ]),
  );
};

describe.each([
  ['in band', '--runInBand'],
  ['in workers', '--maxWorkers=2'],
])('`testNamePattern` of one file, %s', (_, workerArg) => {
  test('filters only that file', () => {
    expect(getStatuses([workerArg])).toEqual({
      'filtered.test.js': ['first: passed', 'second: pending'],
      'unfiltered.test.js': ['first: passed', 'second: passed'],
    });
  });

  test('replaces `--testNamePattern` for that file', () => {
    expect(getStatuses([workerArg, '--testNamePattern=second'])).toEqual({
      'filtered.test.js': ['first: passed', 'second: pending'],
      'unfiltered.test.js': ['first: pending', 'second: passed'],
    });
  });
});

test('`--collectTests` uses the `testNamePattern` of one file', () => {
  expect(getStatuses(['--collectTests'])).toEqual({
    'filtered.test.js': ['first: passed', 'second: pending'],
    'unfiltered.test.js': ['first: passed', 'second: passed'],
  });
});
