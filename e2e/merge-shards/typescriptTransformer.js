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

    const compiledMap = JSON.parse(sourceMapText);
    const map = {
      ...compiledMap,
      file: fileName,
      // The added first line has no mappings
      mappings: `;${compiledMap.mappings}`,
      sources: [fileName],
      sourcesContent: [sourceText],
    };
    const inlineMap = Buffer.from(JSON.stringify(map)).toString('base64');

    // Both the code and the inline source map contain the absolute path
    return {
      code: [
        // Without the comment, Istanbul saves a position that depends on the path
        `/* istanbul ignore next */ const compiledFrom = ${JSON.stringify(fileName)};`,
        outputText.replace(
          /\/\/# sourceMappingURL=.*/,
          `//# sourceMappingURL=data:application/json;base64,${inlineMap}`,
        ),
      ].join('\n'),
      map,
    };
  },
};
