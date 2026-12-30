/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {transpileModule} = require('typescript');

module.exports = {
  process(sourceText, fileName) {
    const {outputText, sourceMapText} = transpileModule(sourceText, {
      compilerOptions: {
        module: 'commonjs',
        sourceMap: true,
        target: 'es2022',
      },
      fileName,
    });

    return {
      code: outputText.replace(/\/\/# sourceMappingURL=.*/, ''),
      map: {...JSON.parse(sourceMapText), file: fileName, sources: [fileName]},
    };
  },
};
