/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @jest-config-loader esbuild-register
 * @jest-config-loader-options {"define": {"SUFFIX": "\"with options\""}}
 */

declare const SUFFIX: string;

// Node cannot run an enum by removing the types.
enum Name {
  Config = 'jest.config.ts',
}

export default {
  jestConfig: `${Name.Config} ${SUFFIX}`,
};
