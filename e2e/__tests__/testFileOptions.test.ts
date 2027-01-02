/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {json as runWithJson} from '../runJest';

const run = (args: Array<string>) => {
  const {json, stderr} = runWithJson('test-file-options', args);
  const statuses = Object.fromEntries(
    json.testResults.map(({assertionResults, name}) => [
      path.basename(name),
      assertionResults.map(({status, title}) => `${title}: ${status}`),
    ]),
  );
  return {statuses, stderr};
};

describe.each([
  {args: ['--runInBand'], serial: true},
  // Without the timings of an earlier run, Jest always uses workers.
  {args: ['--maxWorkers=2', '--no-cache'], serial: false},
])('`testNamePattern` of one file, serial=$serial', ({args, serial}) => {
  test('filters only that file', () => {
    const {statuses, stderr} = run(args);

    expect(stderr).toContain(`serial: ${serial}`);
    expect(statuses).toEqual({
      'filtered.test.js': ['first: passed', 'second: pending'],
      'unfiltered.test.js': ['first: passed', 'second: passed'],
    });
  });

  test('replaces `--testNamePattern` for that file', () => {
    const {statuses, stderr} = run([...args, '--testNamePattern=second']);

    expect(stderr).toContain(`serial: ${serial}`);
    expect(statuses).toEqual({
      'filtered.test.js': ['first: passed', 'second: pending'],
      'unfiltered.test.js': ['first: pending', 'second: passed'],
    });
  });
});

test('`--collectTests` uses the `testNamePattern` of one file', () => {
  expect(run(['--collectTests']).statuses).toEqual({
    'filtered.test.js': ['first: passed', 'second: pending'],
    'unfiltered.test.js': ['first: passed', 'second: passed'],
  });
});
