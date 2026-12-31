/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {fail} = require('@jest/globals');

describe('beforeAll', () => {
  beforeAll(() => {
    fail('beforeAll');
  });

  test('one', () => {});
  test('two', () => {});
});

describe('beforeEach', () => {
  beforeEach(() => {
    fail('beforeEach');
  });

  test('three', () => {
    throw new Error('should not run');
  });
});

describe('afterEach', () => {
  afterEach(() => {
    fail('afterEach');
  });

  test('four', () => {});
});

test('five', () => {});
