/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {resolve} from 'path';
import {extractSummary} from '../Utils';
import runJest from '../runJest';

const DIR = resolve(__dirname, '../native-esm-unmarked-entry');

test('loads test and setup files without a type:module marker as ES modules when they use top-level await', () => {
  const {exitCode, stderr} = runJest(DIR, [], {
    nodeOptions: '--experimental-vm-modules --no-warnings',
  });

  const {summary} = extractSummary(stderr);

  expect(summary).toMatchSnapshot();
  expect(exitCode).toBe(0);
});
