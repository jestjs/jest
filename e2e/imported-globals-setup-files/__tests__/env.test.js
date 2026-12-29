/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  beforeEach as importedBeforeEach,
  expect as importedExpect,
  test as importedTest,
} from '@jest/globals';

importedBeforeEach(() => {
  globalThis.mockFromSetupFile();
});

importedTest('imported globals work after a setup file imports them', () => {
  importedExpect(globalThis.mockFromSetupFile).toHaveBeenCalledTimes(1);
});
