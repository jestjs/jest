/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

let createRuntime;

describe('Runtime', () => {
  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  describe('injectedModuleParameters', () => {
    it('generates the correct args', async () => {
      const runtime = await createRuntime(__filename);

      expect(runtime.executor.injectedModuleParameters).toEqual([
        'module',
        'exports',
        'require',
        '__dirname',
        '__filename',
        'jest',
      ]);
    });

    it('avoid injecting `jest` if `injectGlobals = false`', async () => {
      const runtime = await createRuntime(__filename, {
        injectGlobals: false,
      });

      expect(runtime.executor.injectedModuleParameters).toEqual([
        'module',
        'exports',
        'require',
        '__dirname',
        '__filename',
      ]);
    });
  });
});
