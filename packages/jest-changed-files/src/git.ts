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

const findChangedFilesUsingCommand = async (
  args: Array<string>,
  cwd: string,
): Promise<Array<string>> => {
  const stdout = await runCommand('git', args, {cwd});

  // Without `-z`, Git quotes names with non-ASCII characters, such as
  // "a\303\261o.js".
  return stdout
    .split('\0')
    .filter(s => s !== '')
    .map(changedPath => path.resolve(cwd, changedPath));
};

const adapter: SCMAdapter = {
  findChangedFiles: async (cwd, options) => {
    const changedSince =
      options.withAncestor === true ? 'HEAD^' : options.changedSince;

    const includePaths = (options.includePaths ?? []).map(absoluteRoot =>
      path.normalize(path.relative(cwd, absoluteRoot)),
    );

    if (options.lastCommit === true) {
      return findChangedFilesUsingCommand(
        [
          'show',
          '-z',
          '--name-only',
          '--pretty=format:',
          'HEAD',
          '--',
          ...includePaths,
        ],
        cwd,
      );
    }
    if (changedSince != null && changedSince.length > 0) {
      const [committed, staged, unstaged] = await Promise.all([
        findChangedFilesUsingCommand(
          [
            'diff',
            '-z',
            '--name-only',
            `${changedSince}...HEAD`,
            '--',
            ...includePaths,
          ],
          cwd,
        ),
        findChangedFilesUsingCommand(
          ['diff', '-z', '--cached', '--name-only', '--', ...includePaths],
          cwd,
        ),
        findChangedFilesUsingCommand(
          [
            'ls-files',
            '-z',
            '--other',
            '--modified',
            '--exclude-standard',
            '--',
            ...includePaths,
          ],
          cwd,
        ),
      ]);
      return [...committed, ...staged, ...unstaged];
    }
    const [staged, unstaged] = await Promise.all([
      findChangedFilesUsingCommand(
        ['diff', '-z', '--cached', '--name-only', '--', ...includePaths],
        cwd,
      ),
      findChangedFilesUsingCommand(
        [
          'ls-files',
          '-z',
          '--other',
          '--modified',
          '--exclude-standard',
          '--',
          ...includePaths,
        ],
        cwd,
      ),
    ]);
    return [...staged, ...unstaged];
  },

  getRoot: async cwd => {
    const options = ['rev-parse', '--show-cdup'];

    try {
      const stdout = await runCommand('git', options, {cwd});

      return path.resolve(cwd, stdout);
    } catch {
      return null;
    }
  },
};

export default adapter;
