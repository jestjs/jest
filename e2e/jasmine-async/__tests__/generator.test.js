/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

describe('hook', () => {
  beforeEach(function* () {
    yield Promise.resolve();
  });

  it('runs after a generator hook', () => {});
});

it('is a generator', function* () {
  yield Promise.resolve();
});
