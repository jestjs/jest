/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import * as path from 'node:path';
import runCommand from './runCommand';
import type {SCMAdapter} from './types';

/**
 * Disable any configuration settings that might change Sapling's default output.
 * More info in `sl help environment`.  _HG_PLAIN is intentional
 */
const env = {...process.env, HGPLAIN: '1'};

// Whether `sl` is a steam locomotive or not
let isSteamLocomotive = false;

const adapter: SCMAdapter = {
  findChangedFiles: async (cwd, options) => {
    const includePaths = options.includePaths ?? [];

    // Includes files deleted with or without the command (`-r` and `-d`).
    const args = ['status', '-amnrdu'];
    if (options.withAncestor === true) {
      args.push('--rev', 'first(min(!public() & ::.)^+.^)');
    } else if (
      options.changedSince != null &&
      options.changedSince.length > 0
    ) {
      args.push('--rev', `ancestor(., ${options.changedSince})`);
    } else if (options.lastCommit === true) {
      args.push('--change', '.');
    }
    args.push(...includePaths);

    const stdout = await runCommand('sl', args, {cwd, env});

    return stdout
      .split('\n')
      .filter(s => s !== '')
      .map(changedPath => path.resolve(cwd, changedPath));
  },

  getRoot: async cwd => {
    if (isSteamLocomotive) {
      return null;
    }

    try {
      const root = await runCommand('sl', ['root'], {cwd, env}, child => {
        // Check if we're calling sl (steam locomotive) instead of sl (sapling)
        // by looking for the escape character in the first chunk of data.
        child.stdout?.once('data', (data: Buffer) => {
          if (data[0] !== 27) {
            return;
          }

          isSteamLocomotive = true;
          // It can ignore other signals.
          child.kill('SIGKILL');
        });
      });

      return isSteamLocomotive ? null : root;
    } catch {
      return null;
    }
  },
};

export default adapter;
