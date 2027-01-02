/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

expect.extend({
  toFailSoftly() {
    this.dontThrow();
    return {message: () => 'failed softly', pass: false};
  },
});

beforeAll(() => {
  expect(1).toFailSoftly();
});

test.concurrent('gets the failure of the hook', async () => {});

test.concurrent('concurrent', async () => {});

test('after the concurrent tests', () => {});

test('gets both errors', () => {
  expect.assertions(2);
  throw new Error('thrown');
});
