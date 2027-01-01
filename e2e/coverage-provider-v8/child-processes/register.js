/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const fs = require('node:fs');

// Adds a line, so that the offsets only match if the source map is used.
require.extensions['.custom'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const sourceMap = {
    mappings: `;AAAA${';AACA'.repeat(source.split('\n').length - 1)}`,
    names: [],
    sources: [filename],
    sourcesContent: [source],
    version: 3,
  };
  const encodedMap = Buffer.from(JSON.stringify(sourceMap)).toString('base64');
  module._compile(
    `// Compiled\n${source}\n//# sourceMappingURL=data:application/json;base64,${encodedMap}`,
    filename,
  );
};
