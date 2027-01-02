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

describe('soft failure in beforeAll', () => {
  jest.retryTimes(1, {entireDescribe: true});

  beforeAll(() => {
    expect(1).toFailSoftly();
  });

  test('gets the failure once', () => {});
});
