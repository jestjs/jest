/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {registerHooks} = require('node:module');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'unrs-resolver') {
      const cause = Object.assign(
        new Error('Could not load resolver.win32-x64-msvc.node'),
        {code: 'ERR_DLOPEN_FAILED'},
      );
      throw new Error('Cannot find native binding', {
        cause: new Error('WASI binding not found', {cause}),
      });
    }

    return nextResolve(specifier, context);
  },
});
