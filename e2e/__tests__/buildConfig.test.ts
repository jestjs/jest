/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {mkdtempSync, symlinkSync} from 'graceful-fs';
import {cleanup} from '../Utils';

test('a checkout named jest-circus keeps lazy imports in other packages', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'jest-build-'));
  try {
    // Let the build see a different checkout path without copying the repo.
    symlinkSync(
      path.resolve(__dirname, '../..'),
      path.join(dir, 'jest-circus'),
      'junction',
    );
    const output = execFileSync(
      process.execPath,
      ['--preserve-symlinks', '--input-type=module'],
      {
        cwd: dir,
        encoding: 'utf8',
        input: `
          import {createBuildConfigs} from './jest-circus/scripts/buildUtils.mjs';
          const lazy = {};
          for (const {pkg, webpackConfig} of createBuildConfigs()) {
            if (webpackConfig) {
              const {plugins} = webpackConfig.module.rules[0].use.options;
              lazy[pkg.name] = plugins.some(
                plugin => Array.isArray(plugin) && plugin[1]?.lazy,
              );
            }
          }
          console.log(JSON.stringify(lazy));
        `,
      },
    );

    expect(JSON.parse(output)).toMatchObject({
      '@jest/expect': true,
      '@jest/expect-utils': false,
      '@jest/snapshot-utils': false,
      '@jest/test-utils': true,
      expect: false,
      'jest-circus': false,
    });
  } finally {
    cleanup(dir);
  }
});
