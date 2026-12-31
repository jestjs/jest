/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {fail} = require('@jest/globals');

test.failing('passes with fail', () => {
  fail('expected');
});

test.failing('passes with fail and throw', () => {
  fail('expected');
  throw new Error('expected too');
});

test.failing('fails without fail', () => {});

test.concurrent.failing('passes with fail when concurrent', async () => {
  fail('expected');
});

describe('hook', () => {
  beforeEach(() => {
    fail('in the hook');
  });

  test.failing('fails when a hook fails', () => {
    fail('expected');
  });
});
