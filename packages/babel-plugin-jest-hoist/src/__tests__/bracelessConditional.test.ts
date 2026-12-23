/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import prettier from '@prettier/sync';
import pluginTester from 'babel-plugin-tester';
import type {Options} from 'prettier';
import babelPluginJestHoist from '..';

const prettierOptions: Options = {
  ...prettier.resolveConfig(__filename),
  filepath: __filename,
  parser: 'babel-ts',
};

const formatResult = (code: string) => prettier.format(code, prettierOptions);

pluginTester({
  babel: require('@babel/core'),
  plugin: babelPluginJestHoist,
  pluginName: 'babel-plugin-jest-hoist',
  tests: {
    'braceless conditional with jest.mock': {
      code: formatResult(`
        const useMock = true;
        if (useMock) jest.mock('./dep');
      `),
      formatResult,
      output: formatResult(`
        function _getJestObj() {
          const {jest} = require('@jest/globals');
          _getJestObj = () => jest;
          return jest;
        }
        const useMock = true;
        if (useMock) _getJestObj().mock('./dep');
      `),
    },
  },
});
