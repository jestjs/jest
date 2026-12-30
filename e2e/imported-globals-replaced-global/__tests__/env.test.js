/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {expect: importedExpect, test: importedTest} = require('@jest/globals');

importedTest('imported `expect` is not the replaced global', () => {
  importedExpect(importedExpect).not.toBe(globalThis.expect);
});
