/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const neverSettles = new Promise(() => {});

test.failing(
  'awaits an assertion for too long',
  async () => {
    await expect(neverSettles).resolves.toBe(1);
  },
  50,
);

test.failing('does not await an assertion', () => {
  // eslint-disable-next-line jest/valid-expect
  expect(neverSettles).resolves.toBe(1);
});

describe('with a hook that does not await an assertion', () => {
  const fail = () => {
    throw new Error('expected');
  };

  describe('beforeEach', () => {
    beforeEach(() => {
      // eslint-disable-next-line jest/valid-expect
      expect(neverSettles).resolves.toBe(1);
    });

    test.failing('after beforeEach', fail);
  });

  describe('afterEach', () => {
    afterEach(() => {
      // eslint-disable-next-line jest/valid-expect
      expect(neverSettles).resolves.toBe(1);
    });

    test.failing('before afterEach', fail);
  });
});
