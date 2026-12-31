/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const fs = require('node:fs');
const {ModuleKind, transpileModule} = require('typescript');

module.exports = (configPath, {suffix}) => {
  const {outputText} = transpileModule(fs.readFileSync(configPath, 'utf8'), {
    compilerOptions: {module: ModuleKind.CommonJS},
  });
  const exports = {};
  // eslint-disable-next-line no-new-func
  new Function('exports', outputText)(exports);

  return {jestConfig: exports.default.jestConfig + suffix};
};
