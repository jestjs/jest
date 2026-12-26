/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {AssertionError} from 'node:assert';
import type {Circus} from '@jest/types';
import {UnhandledPromiseRejection} from '../UnhandledPromiseRejection';
import formatNodeAssertErrors from '../formatNodeAssertErrors';
import {getState} from '../state';

const formatErrors = (errors: Array<Circus.TestError>) => {
  const test = {errors} as Circus.TestEntry;
  formatNodeAssertErrors({name: 'test_done', test}, getState());
  return test.errors;
};

test('formats an assertion error inside an unhandled rejection', () => {
  const reason = new AssertionError({
    actual: 1,
    expected: 2,
    operator: 'strictEqual',
  });
  const [[rejection]] = formatErrors([
    [new UnhandledPromiseRejection(reason), new Error('async error')],
  ]);

  expect(rejection).toBeInstanceOf(UnhandledPromiseRejection);
  expect(rejection.cause.message).toContain(
    'Expected value to strictly be equal to:',
  );
});

test('leaves the async error alone for other unhandled rejections', () => {
  const asyncError = new Error('async error');
  const errors: Circus.TestError = [
    new UnhandledPromiseRejection('reason'),
    asyncError,
  ];

  expect(formatErrors([errors])).toEqual([errors]);
  expect(asyncError.message).toBe('async error');
});
