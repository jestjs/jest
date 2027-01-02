/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

describe('setupFile', () => {
  it('has the test globals in the setup file', () => {
    expect(globalThis.describeDefined).toBe(true);
  });
});
