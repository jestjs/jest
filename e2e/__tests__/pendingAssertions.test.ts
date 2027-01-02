/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawnSync} from 'node:child_process';
import {skipSuiteOnJasmine} from '@jest/test-utils';
import {json as runWithJson} from '../runJest';

skipSuiteOnJasmine();

const unfinished = expect.stringContaining(
  'The test ended before this assertion finished.',
);

test('fails tests that end before an assertion finished', () => {
  const {json, stderr} = runWithJson('pending-assertions');
  const results = json.testResults[0].assertionResults;

  expect(
    Object.fromEntries(results.map(({status, title}) => [title, status])),
  ).toEqual({
    'async matcher after resolves, never settles': 'failed',
    'async matcher, never settles': 'failed',
    awaited: 'passed',
    'awaited, with mocked built-ins': 'passed',
    'concurrent, awaited': 'passed',
    'concurrent, not awaited': 'failed',
    'fails after the test': 'failed',
    'never settles, with a mocked push': 'failed',
    'not awaited, but finished': 'passed',
    'rejects, never settles': 'failed',
    'resolves, never settles': 'failed',
    returned: 'passed',
    'unusual promise, never settles': 'failed',
    'unusual promise, throws': 'passed',
    'waits for the late failure': 'passed',
  });
  expect(
    stderr.match(
      /The test ended before this assertion finished\. Make sure that the test waits for it, usually with `await` before `expect`\.\n\n.*?> \d+ \| {3,5}expect\(/gs,
    ),
  ).toHaveLength(8);
});

test('accepts a `test.failing` test that times out while it awaits an assertion', () => {
  const {json} = runWithJson('pending-assertions-timeout', ['failing.test.js']);

  expect(json.testResults[0].assertionResults).toMatchObject([
    {failureMessages: [], status: 'passed'},
    {
      failureMessages: [expect.stringContaining('Failing test passed')],
      status: 'failed',
    },
    // Hooks of such a test aren't supposed to fail.
    {failureMessages: [unfinished], status: 'failed'},
    {failureMessages: [unfinished], status: 'failed'},
  ]);
});

test('blames only the test that made the assertion', () => {
  const {json, stderr} = runWithJson('pending-assertions-owner', [
    'owner.test.js',
  ]);
  const results = json.testResults[0].assertionResults;

  expect(results.map(({status, title}) => [title, status])).toEqual([
    ['starts an assertion that never settles', 'failed'],
    ['settles its promise', 'passed'],
    ['starts an assertion that fails', 'failed'],
    ['lets it fail', 'passed'],
    ['starts an assertion with the wrong result', 'failed'],
    ['settles it the wrong way', 'passed'],
    ['starts assertions that pass', 'failed'],
    ['does not count them', 'passed'],
    ['starts an assertion that fails without throwing', 'failed'],
    ['gets the failure, since nothing else would report it', 'failed'],
    ['starts a matcher that makes an assertion', 'failed'],
    ['starts an async matcher', 'failed'],
    ['does not count the async matcher', 'passed'],
    ['starts an async matcher after resolves', 'failed'],
    ['does not count the async matcher after resolves', 'passed'],
    ['fails softly before it ends too early', 'failed'],
    ['keeps only its own soft failure', 'failed'],
    ['async matcher after resolves, awaited', 'passed'],
    ['async matcher after rejects fails', 'failed'],
    ['failures that the test handles', 'passed'],
    ['async matcher after resolves, not awaited, but finished', 'passed'],
    ['times out before it makes an assertion', 'failed'],
    ['is not blamed for the assertion after the timeout', 'passed'],
    ['does not await a helper', 'passed'],
    ['is not blamed for the assertion of the helper', 'passed'],
  ]);
  // One for each assertion, and none for what happens to it later.
  const errorCounts = Object.fromEntries(
    results.map(({failureMessages, title}) => [title, failureMessages?.length]),
  );
  expect(errorCounts).toMatchObject({
    'fails softly before it ends too early': 2,
    'keeps only its own soft failure': 1,
    'starts an async matcher after resolves': 2,
  });
  const inOrder = results.find(
    ({title}) => title === 'starts an async matcher after resolves',
  )!.failureMessages!;
  const [first, second] = inOrder.map(message =>
    Number(/owner\.test\.js:(\d+):/.exec(message)![1]),
  );
  expect(second).toBe(first + 1);
  for (const [title, line] of [
    ['starts an assertion that fails', 'toFailLater'],
    ['starts an assertion with the wrong result', 'rejects.toBe'],
    ['starts a matcher that makes an assertion', 'toWaitFor(1)'],
  ]) {
    const {failureMessages} = results.find(result => result.title === title)!;
    expect(failureMessages).toEqual([unfinished]);
    // Not the later failure as well.
    expect(failureMessages![0]).not.toContain('received');
    expect(failureMessages![0]).not.toContain('failed later');
    expect(stderr).toMatch(
      new RegExp(
        `● ${title}\\n\\n.*\\n\\n(?:.*\\n)*?.*> \\d+ \\|.*${line.replaceAll(/[().]/g, String.raw`\$&`)}`,
      ),
    );
  }
});

test('reports a failure and a wrong number of assertions once', () => {
  const {json} = runWithJson('pending-assertions-owner', [
    'concurrent.test.js',
  ]);

  expect(
    json.testResults[0].assertionResults.map(({failureMessages, title}) => [
      title,
      failureMessages,
    ]),
  ).toEqual([
    [
      'gets the failure of the hook',
      [expect.stringContaining('failed softly')],
    ],
    ['concurrent', []],
    ['after the concurrent tests', []],
    [
      'gets both errors',
      [
        expect.stringContaining('thrown'),
        expect.stringContaining('expect.assertions(2)'),
      ],
    ],
  ]);
});

test('lets a test that timed out clean up when its assertion finishes', () => {
  const {json} = runWithJson('pending-assertions-timeout', ['timeout.test.js']);
  const results = json.testResults[0].assertionResults;

  expect(results.map(({status, title}) => [title, status])).toEqual([
    ['awaits an assertion for too long', 'failed'],
    ['cleaned up after it', 'passed'],
    ['awaits several assertions for too long', 'failed'],
    ['cleaned up after them', 'passed'],
  ]);
  // It awaits the assertion, so it isn't told to.
  for (const {failureMessages, status} of results) {
    expect(failureMessages).toEqual(
      status === 'failed' ? [expect.stringContaining('Exceeded timeout')] : [],
    );
  }
});

test('lets an attempt that timed out clean up during the retry', () => {
  const {json} = runWithJson('pending-assertions-timeout', ['retry.test.js']);

  expect(json.testResults[0].assertionResults).toMatchObject([
    {invocations: 2, status: 'passed'},
  ]);
});

test('does not count an assertion of an earlier attempt for a retry', () => {
  const {json} = runWithJson('pending-assertions-retry', ['retry.test.js']);
  const [{failureMessages, invocations, status}] =
    json.testResults[0].assertionResults;

  expect(status).toBe('failed');
  expect(invocations).toBe(2);
  expect(failureMessages[0]).toContain('expect.hasAssertions()');
});

test('does not count the assertions of a custom matcher of an earlier attempt for a retry', () => {
  const {json} = runWithJson('pending-assertions-retry', ['nested.test.js']);
  const results = json.testResults[0].assertionResults;

  expect(results).toMatchObject([
    {invocations: 2, status: 'failed'},
    {invocations: 2, status: 'failed'},
    {invocations: 2, status: 'failed'},
    {invocations: 2, status: 'passed'},
    {invocations: 2, status: 'passed'},
    {invocations: 2, status: 'failed'},
    {invocations: 2, status: 'passed'},
  ]);
  expect(results[5].failureMessages).toEqual([
    expect.stringContaining('failed softly'),
  ]);
  expect(results[0].failureMessages[0]).toContain('received zero assertion');
  expect(results[1].failureMessages[0]).toContain('received zero assertion');
  expect(results[2].failureMessages[0]).toContain(
    'Expected two assertions to be called but received one',
  );
});

test('fails a retry that awaits a wrong assertion of an earlier attempt', () => {
  const {json, stderr} = runWithJson('pending-assertions-retry', [
    'retained.test.js',
  ]);

  expect(
    json.testResults[0].assertionResults.map(
      ({failureMessages, invocations}) => [
        invocations,
        failureMessages![0].split('\n    at ', 1)[0],
      ],
    ),
  ).toEqual([
    [2, expect.stringMatching(/^Error: expect.*Expected: "right"/s)],
    [2, expect.stringMatching(/^Error: expect.*Resolved to value: "wrong"$/s)],
    [2, 'Error: failed later'],
  ]);
  expect(stderr).not.toContain('ended before this assertion finished');
  expect(stderr).toContain('Resolved to value: "wrong"');
  expect(stderr).toContain('failed later');
});

test('fails a retry that awaits a soft failure of an earlier attempt', () => {
  const {json} = runWithJson('pending-assertions-retry', [
    'retainedSoftFailure.test.js',
  ]);
  const results = json.testResults[0].assertionResults;

  expect(results).toHaveLength(5);
  for (const {failureMessages, invocations, status} of results) {
    expect({invocations, status}).toEqual({invocations: 2, status: 'failed'});
    expect(failureMessages).toEqual([expect.stringContaining('failed softly')]);
  }
});

test('fails a retry that awaits a soft failure of an attempt before the last one', () => {
  const {json} = runWithJson('pending-assertions-retry', [
    'retainedForLater.test.js',
  ]);

  expect(json.testResults[0].assertionResults).toMatchObject([
    {
      failureMessages: [expect.stringContaining('first attempt failed softly')],
      invocations: 3,
      status: 'failed',
    },
  ]);
});

test('fails a retry after concurrent tests that awaits a soft failure of an earlier attempt', () => {
  const {json} = runWithJson('pending-assertions-retry', [
    'retainedAfterConcurrent.test.js',
  ]);

  expect(json.testResults[0].assertionResults).toMatchObject([
    {
      failureMessages: [expect.stringContaining('failed softly')],
      invocations: 2,
      status: 'failed',
    },
    {status: 'passed'},
  ]);
});

test('reports the unfinished assertions of a suite hook with the hook', () => {
  const {exitCode, json, stderr} = runWithJson('pending-assertions-hooks');
  const results = json.testResults[0].assertionResults;
  const error = 'The hook ended before this assertion finished.';

  expect(
    results.map(({failureMessages, title}) => [title, failureMessages]),
  ).toEqual([
    ['before the hook', []],
    ['is not blamed', []],
    ['needs the hook', [expect.stringContaining(error)]],
    [
      'is not told that there was no assertion',
      [expect.stringContaining(error)],
    ],
    ['gets no other message', [expect.stringContaining(error)]],
    ['gets only that error', [expect.stringContaining('hook failed')]],
    ['can finish it', []],
    ['before the matcher starts', []],
    [
      'does not count the assertion of the matcher',
      [expect.stringContaining('received zero assertion')],
    ],
    ['counts the assertion of the callback', []],
  ]);
  expect(
    results.find(({title}) => title === 'gets no other message')!
      .failureMessages![0],
  ).not.toContain('received');
  // The one in `afterAll` fails the file.
  expect(stderr).toMatch(
    /Test suite failed to run\n\n\s+The hook ended before this assertion finished\./,
  );
  expect(exitCode).toBe(1);
});

test('works when a setup file loaded an older version of `expect`', () => {
  const {json} = runWithJson('pending-assertions-old-expect');
  const results = json.testResults[0].assertionResults;

  expect(results.map(({status, title}) => [title, status])).toEqual([
    ['never settles', 'failed'],
    ['matcher', 'passed'],
    ['resolves', 'passed'],
  ]);
});

test('does not keep assertions when `expect` runs without Jest', () => {
  const {stdout} = spawnSync(
    process.execPath,
    [
      '-e',
      `const {expect} = require(${JSON.stringify(require.resolve('expect'))});
      expect(new Promise(() => {})).resolves.toBe(1);
      process.stdout.write(String(expect.getState().currentPendingAssertions));`,
    ],
    {encoding: 'utf8'},
  );

  expect(stdout).toBe('undefined');
});

test('reports an error that the environment throws after a hook as a failure of the hook', () => {
  const {exitCode, json, stderr} = runWithJson(
    'pending-assertions-throwing-environment',
  );

  expect(json).toMatchObject({numFailedTests: 1, numPassedTests: 1});
  expect(json.testResults[0].message).toContain('environment check failed');
  expect(stderr).toContain('cleaned up the block');
  expect(stderr).toContain('cleaned up the file');
  expect(exitCode).toBe(1);
});
