/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

describe.each([
  [
    'throws',
    () => {
      throw new Error('fail');
    },
  ],
  ['rejects', () => Promise.reject(new Error('fail'))],
  ['times out', () => new Promise(() => {})],
  ['calls done with an error', done => done(new Error('fail'))],
  ['fails an expectation', () => expect(1).toBe(2)],
])('%s', (name, failingHook) => {
  beforeEach(failingHook, 50);
  beforeEach(() => console.log(`[[${name}: later beforeEach]]`));
  afterEach(() => console.log(`[[${name}: afterEach]]`));

  it('fails', () => console.log(`[[${name}: test]]`));
});
