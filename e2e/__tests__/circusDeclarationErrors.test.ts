/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {extractSummary, replaceJestBuildLineNumbers} from '../Utils';
import runJest from '../runJest';

it('defining tests and hooks asynchronously throws', () => {
  const result = runJest('circus-declaration-errors', [
    'asyncDefinition.test.js',
  ]);

  expect(result.exitCode).toBe(1);

  const {rest} = extractSummary(result.stderr);
  expect(replaceJestBuildLineNumbers(rest)).toMatchSnapshot();
});
