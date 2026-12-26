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
          for (const {pkg, webpackConfig} of createBuildConfigs()) {
            const plugins = webpackConfig?.module.rules[0].use.options.plugins;
            if (plugins?.some(plugin => Array.isArray(plugin) && plugin[1]?.lazy)) {
              console.log(pkg.name);
            }
          }
        `,
      },
    );

    const lazyPackages = output.trim().split(/\r?\n/);
    expect(lazyPackages).toContain('@jest/test-utils');
    expect(lazyPackages).not.toContain('jest-circus');
  } finally {
    cleanup(dir);
  }
});
