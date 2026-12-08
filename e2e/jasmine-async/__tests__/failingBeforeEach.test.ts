/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

describe.each([
  [
    'throws',
    () => {
      throw new Error('failed beforeEach');
    },
  ],
  [
    'rejects',
    async () => {
      throw new Error('failed beforeEach');
    },
  ],
])('when beforeEach %s', (name, setup) => {
  beforeEach(setup);

  beforeEach(() => {
    console.log(`${name}: next beforeEach`);
  });

  afterEach(() => {
    console.log(`${name}: afterEach`);
  });

  test('must not run', () => {
    console.log(`${name}: body`);
  });
});

test('unrelated test still runs', () => {
  console.log('unrelated body');
});
