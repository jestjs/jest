/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

try {
  require.resolve('@babel/core');
} catch (error: any) {
  if (error.code !== 'MODULE_NOT_FOUND') {
    throw error;
  }

  throw new Error(
    'babel-jest: `@babel/core` is not installed. `babel-jest` is the default transformer of Jest and needs it. Install `@babel/core`, or set `transform: {}` in your Jest config to run your files without Babel.',
    {cause: error},
  );
}
