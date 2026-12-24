/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
/* global document */
'use strict';

beforeEach(() => {
  jest.spyOn(console, 'error');
  console.error.mockImplementation(() => {});
});

afterEach(() => {
  console.error.mockRestore();
});

test('can mock console.error calls from jsdom', () => {
  // copied and modified for tests from:
  // https://github.com/facebook/react/blob/46b3c3e4ae0d52565f7ed2344036a22016781ca0/packages/shared/invokeGuardedCallback.js#L62-L147
  const fakeNode = document.createElement('react');

  const evt = document.createEvent('Event');
  const evtType = 'react-invokeguardedcallback';
  function callCallback() {
    fakeNode.removeEventListener(evtType, callCallback, false);
    throw new Error('this is an error in an event callback');
  }

  function onError(event) {}

  globalThis.addEventListener('error', onError);
  fakeNode.addEventListener(evtType, callCallback, {capture: false});
  evt.initEvent(evtType, false, false);
  fakeNode.dispatchEvent(evt);
  globalThis.removeEventListener('error', onError);

  expect(console.error).toHaveBeenCalledTimes(1);
  expect(console.error).toHaveBeenCalledWith(
    expect.objectContaining({
      detail: expect.objectContaining({
        message: 'this is an error in an event callback',
      }),
    }),
  );
});
