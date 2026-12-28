/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
'use strict';

describe('afterAll', () => {
  afterAll(() => {
    Promise.reject(new Error('Rejected in afterAll'));
  });

  test('passes', () => {});
});

test('passing test', () => {
  Promise.reject(new Error('Rejected in test'));
});

test('closed window', () => {
  globalThis.window.close();
  Promise.reject(new Error('Rejected after close'));
});
