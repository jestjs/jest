/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Circus} from '@jest/types';
import {runTest} from '../__mocks__/testUtils';
import {UnhandledPromiseRejection} from '../UnhandledPromiseRejection';
import {ROOT_DESCRIBE_BLOCK_NAME} from '../state';
import {
  callAsyncCircusFn,
  makeDescribe,
  makeRunResult,
  makeSingleTestResult,
  makeTest,
  parseSingleTestResult,
} from '../utils';

const makeFailedTestResult = (error: Error) => {
  const rootDescribe = makeDescribe(ROOT_DESCRIBE_BLOCK_NAME);
  const test = makeTest(
    () => {},
    undefined,
    false,
    'fails with cause',
    rootDescribe,
    undefined,
    new Error('async error'),
    false,
  );

  test.errors.push(error);
  test.status = 'done';

  return makeSingleTestResult(test);
};

test('makeTestResults does not thrown a stack overflow exception', () => {
  let testString = 'describe("top level describe", () => {';
  const numberOfTestBlocks = 150_000;
  let currentTestIndex = 0;

  while (currentTestIndex < numberOfTestBlocks) {
    testString += `test("should do something #${currentTestIndex++}", () => {});`;
  }

  testString += '})';

  const {stdout} = runTest(testString);

  expect(stdout.split('\n')).toHaveLength(900_010);
});

test('makeSingleTestResult serializes nested Error.cause', () => {
  const error = new Error('error during f', {
    cause: new Error('error during g'),
  });

  const result = makeFailedTestResult(error);

  expect(result.errors[0]).toContain('[cause]: Error: error during g');
});

test('makeSingleTestResult serializes string Error.cause', () => {
  const error = new Error('error during f', {cause: 'here is the cause'});

  const result = makeFailedTestResult(error);

  expect(result.errors[0]).toContain('[cause]: here is the cause');
});

test('makeSingleTestResult protects against circular Error.cause', () => {
  const error = new Error('error during f') as Error & {cause?: unknown};
  error.cause = error;

  const result = makeFailedTestResult(error);

  expect(result.errors[0]).toContain('[Circular cause]');
});

test('makeSingleTestResult serializes the inner errors of an AggregateError', () => {
  const error = new AggregateError([
    new Error('inner A'),
    new Error('inner B'),
  ]);

  const result = makeFailedTestResult(error);

  expect(result.errors[0]).toContain('[errors]: Error: inner A');
  expect(result.errors[0]).toContain('[errors]: Error: inner B');
});

test('makeSingleTestResult protects against a circular AggregateError', () => {
  const error = new AggregateError([]);
  error.errors.push(error);

  const result = makeFailedTestResult(error);

  expect(result.errors[0]).toContain('[Circular errors]');
});

test('makeSingleTestResult serializes retry reasons', () => {
  const rootDescribe = makeDescribe(ROOT_DESCRIBE_BLOCK_NAME);
  const test = makeTest(
    () => {},
    undefined,
    false,
    'flaky test',
    rootDescribe,
    undefined,
    new Error('async error'),
    false,
  );

  const retryReason = new Error('flaked', {
    cause: new Error('the flake reason'),
  });
  test.retryReasons.push(retryReason);
  test.errors.push(new Error('failed for good'));
  test.status = 'done';

  const result = makeSingleTestResult(test);

  expect(result.retryReasons[0]).toContain('Error: flaked');
  expect(result.retryReasons[0]).toContain('[cause]: Error: the flake reason');
  expect(result.retryReasonsDetailed[0]).toBe(retryReason);

  // The per-test-case result reports the same retries, rendered by the caller
  // that owns the config.
  expect(
    parseSingleTestResult(result, error => `rendered: ${error.message}`)
      .retryMessages,
  ).toEqual(['rendered: flaked']);
});

test('makeSingleTestResult keeps primitive retry errors independent', () => {
  const rootDescribe = makeDescribe(ROOT_DESCRIBE_BLOCK_NAME);
  const asyncError = new Error('hook location');
  const test = makeTest(
    () => {},
    undefined,
    false,
    'primitive hook errors',
    rootDescribe,
    undefined,
    asyncError,
    false,
  );

  test.retryReasons.push(['first primitive', asyncError]);
  test.errors.push(['second primitive', asyncError]);
  test.status = 'done';

  const result = makeSingleTestResult(test);

  expect(result.retryReasons[0]).toContain('first primitive');
  expect(result.retryReasons[0]).not.toContain('second primitive');
  expect(result.errors[0]).toContain('second primitive');
  expect(result.errors[0]).not.toContain('first primitive');
  expect(asyncError.message).toBe('hook location');
});

describe('a thrown value that is not an error', () => {
  const location =
    '\n    at Object.test (/a.test.js:3:1)\n    at run (/b.js:1:1)';

  const makeErrors = (...errors: Array<Circus.TestError>) => {
    const test = makeTest(
      () => {},
      undefined,
      false,
      'throws a value',
      makeDescribe(ROOT_DESCRIBE_BLOCK_NAME),
      undefined,
      new Error('unused'),
      false,
    );
    test.errors.push(...errors);
    test.status = 'done';
    return makeSingleTestResult(test);
  };

  test.each(['Error', 'Error: ', 'Error: thrown: "value"'])(
    'is reported once, at the test or hook (saved stack starts with `%s`)',
    header => {
      const asyncError = new Error('thrown: "value"');
      asyncError.stack = `${header}${location}`;

      const {errors, errorsDetailed} = makeErrors(['value', asyncError]);

      expect(errors).toEqual([`Error: thrown: "value"${location}`]);
      expect(errorsDetailed[0]).not.toHaveProperty('cause');
    },
  );

  test.each([
    ['there is no saved stack', 'value'],
    ['the saved stack has no frames', ['value', {stack: 'Error'}]],
    ['the saved stack is not a string', ['value', {stack: {}}]],
  ] as Array<[string, Circus.TestError]>)(
    'has no location when %s',
    (_, error) => {
      expect(makeErrors(error).errors).toEqual(['Error: thrown: "value"']);
    },
  );
});

test('makeRunResult keeps the unserialized unhandled errors', () => {
  const error = new Error('unhandled');
  const result = makeRunResult(makeDescribe(ROOT_DESCRIBE_BLOCK_NAME), [error]);

  expect(result.unhandledErrorsDetailed[0]).toBe(error);
  expect(result.unhandledErrors[0]).toBe(error.stack);
});

test('labels the unhandled rejection without changing its reason', () => {
  const reason = Object.freeze(new TypeError('shared reason'));
  const {unhandledErrorsDetailed} = makeRunResult(
    makeDescribe(ROOT_DESCRIBE_BLOCK_NAME),
    [new UnhandledPromiseRejection(reason), reason],
  );
  expect(unhandledErrorsDetailed[0].message).toBe(
    'Unhandled promise rejection',
  );
  expect(unhandledErrorsDetailed[0].cause).toBe(reason);
  expect(unhandledErrorsDetailed[1]).toBe(reason);
});

test('keeps the message of an unhandled rejection that is not an error', () => {
  const {unhandledErrors} = makeRunResult(
    makeDescribe(ROOT_DESCRIBE_BLOCK_NAME),
    [new UnhandledPromiseRejection({message: 'only a message'})],
  );
  expect(unhandledErrors).toEqual([
    'Unhandled promise rejection\n\n[cause]: only a message',
  ]);
});

test('a generator test body receives the shared test context', async () => {
  const rootDescribe = makeDescribe(ROOT_DESCRIBE_BLOCK_NAME);
  const testContext = {fromHook: 'hook value'};
  let sawSharedContext = false;
  const circusTest = makeTest(
    function* (this: Circus.TestContext) {
      sawSharedContext = this === testContext;
    } as unknown as Circus.TestFn,
    undefined,
    false,
    'generator test',
    rootDescribe,
    undefined,
    new Error('async error'),
    false,
  );

  await callAsyncCircusFn(circusTest, testContext, {isHook: false});

  expect(sawSharedContext).toBe(true);
});

test('a late done callback does not affect a later invocation', async () => {
  const rootDescribe = makeDescribe(ROOT_DESCRIBE_BLOCK_NAME);
  let firstDone: Circus.DoneFn = () => {};
  const circusTest = makeTest(
    done => {
      firstDone = done;
    },
    undefined,
    false,
    'done callback test',
    rootDescribe,
    undefined,
    new Error('async error'),
    false,
  );
  const options = {isHook: false};

  const firstInvocation = callAsyncCircusFn(circusTest, {}, options);
  firstDone(new Error('first failure'));
  await expect(firstInvocation).rejects.toThrow('first failure');

  let secondDone: Circus.DoneFn = () => {};
  circusTest.fn = done => {
    secondDone = done;
  };

  const secondInvocation = callAsyncCircusFn(circusTest, {}, options);
  firstDone();
  secondDone();

  await expect(secondInvocation).resolves.toBeUndefined();
});

test.each([
  ['a path', String.raw`C:\temp\new`, String.raw`"C:\\temp\\new"`],
  ['an invalid escape', String.raw`\u{110000}`, String.raw`"\\u{110000}"`],
  [
    'several lines',
    {a: {b: 1}},
    'Object {\n  "a": Object {\n    "b": 1,\n  },\n}',
  ],
])(
  'shows the returned value of a test as it is: %s',
  async (_, value, shown) => {
    const run = (fn: Circus.TestFn) =>
      callAsyncCircusFn(
        makeTest(
          fn,
          undefined,
          false,
          'returns a value',
          makeDescribe(ROOT_DESCRIBE_BLOCK_NAME),
          undefined,
          new Error('async error'),
          false,
        ),
        {},
        {isHook: false},
      );

    await expect(
      run((() => value) as unknown as Circus.TestFn),
    ).rejects.toThrow(
      new Error(
        `test functions can only return Promise or undefined.\nReturned value: ${shown}`,
      ),
    );
    await expect(
      run(((done: () => void) => {
        done();
        return value;
      }) as unknown as Circus.TestFn),
    ).rejects.toThrow(
      new Error(
        "Test functions cannot both take a 'done' callback and return something. Either use a 'done' callback, or return a promise.\n" +
          `Returned value: ${shown}`,
      ),
    );
  },
);
