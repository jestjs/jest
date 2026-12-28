/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

async function failBeforeHandlingRejection() {
  const task = Promise.reject(new Error('Task failed'));
  expect(3).toBe(2);
  await task.catch(() => {});
}

describe('test body', () => {
  let task;

  afterAll(() => task.catch(() => {}));

  test('fails before handling the rejection', () => {
    task = Promise.reject(new Error('Handled in afterAll'));
    return failBeforeHandlingRejection();
  });
});

describe('afterAll', () => {
  afterAll(failBeforeHandlingRejection);
  test('passes', () => {});
});

test.failing('expected failure', failBeforeHandlingRejection);

test('stray timer', () => {
  setTimeout(() => {
    throw new Error('Timer failed');
  }, 0);
  expect(3).toBe(2);
});
