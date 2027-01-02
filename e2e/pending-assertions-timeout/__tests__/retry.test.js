/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.retryTimes(1, {retryImmediately: true});

const {promise, resolve} = Promise.withResolvers();
let attempts = 0;
let isOpen = false;

test('cleans up the first attempt', async () => {
  attempts++;
  if (attempts === 2) {
    expect(isOpen).toBe(true);
    resolve('wrong');
    await new Promise(resolve => {
      setImmediate(resolve);
    });
    expect(isOpen).toBe(false);
    return;
  }
  isOpen = true;
  try {
    await expect(promise).resolves.toBe('right');
  } catch {
    // The attempt already failed.
  } finally {
    isOpen = false;
  }
}, 50);
