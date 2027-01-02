/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import hg from '../hg';
import runCommand from '../runCommand';

jest.mock('../runCommand', () => ({__esModule: true, default: jest.fn()}));

test('lists removed and missing files as changed', async () => {
  jest.mocked(runCommand).mockResolvedValue('removed.js\nmissing.js');

  await expect(hg.findChangedFiles(__dirname, {})).resolves.toEqual([
    path.join(__dirname, 'removed.js'),
    path.join(__dirname, 'missing.js'),
  ]);
  expect(runCommand).toHaveBeenCalledWith(
    'hg',
    ['status', '-amnrdu'],
    expect.anything(),
  );
});
