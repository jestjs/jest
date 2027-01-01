/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import execa from 'execa';

const cwd = path.resolve(__dirname, '../load-config');

// The build replaces some uses of `NODE_ENV`, so the built package has to run.
test.each([
  [{}, undefined, 'test'],
  [{}, '', ''],
  [{}, 'development', 'development'],
  [{setNodeEnv: false}, undefined, 'undefined'],
])(
  '`loadConfig(%j)` with `NODE_ENV` %j gives %j',
  async (options, nodeEnv, expected) => {
    const {stdout} = await execa(
      'node',
      ['loadConfig.js', JSON.stringify(options)],
      {cwd, env: {NODE_ENV: nodeEnv}},
    );

    expect(JSON.parse(stdout)).toEqual({
      inConfig: expected,
      inProcess: expected,
    });
  },
);
