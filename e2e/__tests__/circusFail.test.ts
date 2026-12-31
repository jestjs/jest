/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {skipSuiteOnJasmine} from '@jest/test-utils';
import {extractSummary} from '../Utils';
import runJest, {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

const getResults = (testFile: string, args: Array<string> = []) => {
  const {exitCode, json} = runWithJson('circus-fail', [testFile, ...args]);
  const [{assertionResults, message}] = json.testResults;
  const statuses = Object.fromEntries(
    assertionResults.map(({status, title}) => [title, status]),
  );
  return {assertionResults, exitCode, message, statuses};
};

test('reports the reason and the location of the call', () => {
  const {exitCode, stderr} = runJest('circus-fail', ['reasons.test.js']);

  expect(exitCode).toBe(1);
  expect(extractSummary(stderr).rest).toMatchSnapshot();
});

test('fails only the test that called it', () => {
  const {exitCode, message, statuses} = getResults('tests.test.js');

  expect(exitCode).toBe(1);
  expect(statuses).toEqual({
    'fails after an await': 'failed',
    'fails from a listener added in beforeAll': 'failed',
    'fails when the error is caught': 'failed',
    'fast one passes': 'passed',
    'last one passes': 'passed',
    passes: 'passed',
    'slow one fails': 'failed',
  });
  expect(message).not.toContain('Test suite failed to run');
});

test('counts as the expected failure of `test.failing`', () => {
  const {assertionResults, exitCode, statuses} = getResults('failing.test.js');

  expect(exitCode).toBe(1);
  expect(statuses).toEqual({
    'fails when a hook fails': 'failed',
    'fails without fail': 'failed',
    'passes with fail': 'passed',
    'passes with fail and throw': 'passed',
    'passes with fail when concurrent': 'passed',
  });
  const hookFailure = assertionResults.find(
    ({title}) => title === 'fails when a hook fails',
  );
  expect(hookFailure?.failureMessages).toEqual([
    expect.stringContaining('in the hook'),
  ]);
});

test('fails the tests that a hook belongs to', () => {
  const {assertionResults, exitCode, message, statuses} =
    getResults('hooks.test.js');

  expect(exitCode).toBe(1);
  expect(statuses).toEqual({
    five: 'passed',
    four: 'failed',
    one: 'failed',
    three: 'failed',
    two: 'failed',
  });
  for (const {failureMessages} of assertionResults) {
    expect(failureMessages!.length).toBeLessThanOrEqual(1);
  }
  expect(message).not.toContain('should not run');
  expect(message).not.toContain('Test suite failed to run');
});

test.each(['afterAll', 'describe'])(
  'fails the test file when called in %s',
  name => {
    const {exitCode, message, statuses} = getResults(`${name}.test.js`);

    expect(exitCode).toBe(1);
    expect(statuses).toEqual({passes: 'passed'});
    expect(message).toContain('Test suite failed to run');
    expect(message).toMatch(/Failed: "(afterAll|in describe)"/);
  },
);

test('throws when the results are already reported', () => {
  const {exitCode, stderr} = runJest('circus-fail', ['late.test.js']);

  expect(exitCode).not.toBe(0);
  expect(stderr).toContain(
    '`fail` was called after the test environment was torn down',
  );
  expect(stderr).toContain('too late');
});

test('can be retried', () => {
  const {assertionResults, exitCode} = getResults('retry.test.js');

  expect(exitCode).toBe(0);
  expect(assertionResults[0].invocations).toBe(3);
});

test.each([true, false])(
  'fail is import-only with injectGlobals=%s',
  injectGlobals => {
    const {exitCode, message, statuses} = getResults('imported.test.js', [
      `--injectGlobals=${injectGlobals}`,
    ]);

    expect(exitCode).toBe(1);
    expect(statuses).toEqual({imported: 'failed', 'is not a global': 'passed'});
    expect(message).toContain('Failed: "imported"');
  },
);

test('reports failures from a shared server against the file, not a concurrent test', () => {
  const {exitCode, message, statuses} = getResults('server.test.js');

  expect(exitCode).toBe(1);
  expect(statuses).toEqual({client: 'passed', sibling: 'passed'});
  expect(message).toContain('Test suite failed to run');
  expect(message).toContain('Failed: "/overlap"');
  expect(message).toContain('Failed: "/after"');
});
