/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

module.exports = {
  process: code => ({
    code,
    map: {
      mappings: 'AAAA',
      names: [],
      sources: ['original.ts'],
      sourcesContent: [code],
      version: 3,
    },
  }),
};
