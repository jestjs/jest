/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

const attempts = {};
const count = name => {
  attempts[name] = (attempts[name] ?? 0) + 1;
  return attempts[name];
};

jest.retryTimes(1);

test('uses the retries of the file', () => {
  expect(count('file')).toBe(2);
});

describe('more retries', () => {
  jest.retryTimes(3, {logErrorsBeforeRetry: true, retryImmediately: true});

  test('uses the retries of its block', () => {
    expect(count('block')).toBe(4);
  });

  describe('nested', () => {
    test('inherits the retries of the enclosing block', () => {
      expect(count('nested')).toBe(4);
    });
  });
});

describe('no retries', () => {
  jest.retryTimes(0);

  test('is not retried', () => {
    expect(count('none')).toBe(2);
  });
});

describe('called again', () => {
  jest.retryTimes(1);
  jest.retryTimes(0);

  test('uses the last call', () => {
    expect(count('again')).toBe(2);
  });
});

describe('no call', () => {
  test('uses the retries of the file', () => {
    expect(count('noCall')).toBe(2);
  });
});
