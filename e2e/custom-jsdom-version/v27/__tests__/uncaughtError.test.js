/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
/* global document, window */
'use strict';

test('reports an uncaught error once', () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation();
  // Jest fails the test for an uncaught error without a listener
  globalThis.addEventListener('error', () => {});
  const button = document.createElement('button');
  button.addEventListener('click', () => {
    throw new Error('uncaught');
  });

  button.click();

  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError.mock.calls[0][0].message).toContain('uncaught');
});
