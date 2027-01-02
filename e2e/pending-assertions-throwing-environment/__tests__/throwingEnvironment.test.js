/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

describe('with a hook', () => {
  beforeAll(() => {});

  afterAll(() => {
    console.log('cleaned up the block');
  });

  test('fails', () => {});
});

afterAll(() => {
  console.log('cleaned up the file');
});

test('passes', () => {});
