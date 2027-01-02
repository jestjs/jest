/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Config} from '@jest/types';
import {
  type Repos,
  findRepos,
  getChangedFilesForRepos,
} from 'jest-changed-files';
import {formatExecError} from 'jest-message-util';
import type {ChangedFilesFailure, ChangedFilesResult} from './types';

// Finding the repos spawns `git`, `hg` and `sl` once per root, so watch re-runs
// reuse the result. A repo created or removed in between is not noticed.
const reposCache = new Map<string, Promise<Repos>>();

const findReposOnce = (roots: Array<string>): Promise<Repos> => {
  const cacheKey = JSON.stringify([...roots].sort());

  let reposPromise = reposCache.get(cacheKey);
  if (reposPromise === undefined) {
    reposPromise = findRepos(roots);
    reposCache.set(cacheKey, reposPromise);
  }

  return reposPromise;
};

export default function getChangedFilesPromise(
  globalConfig: Config.GlobalConfig,
  configs: Array<Config.ProjectConfig>,
): Promise<ChangedFilesResult> | undefined {
  if (globalConfig.onlyChanged) {
    const allRootsForAllProjects = new Set(
      configs.flatMap(config => config.roots || []),
    );
    const roots = [...allRootsForAllProjects];

    return findReposOnce(roots)
      .then(repos =>
        getChangedFilesForRepos(repos, roots, {
          changedSince: globalConfig.changedSince,
          lastCommit: globalConfig.lastCommit,
          withAncestor: globalConfig.changedFilesWithAncestor,
        }),
      )
      .catch((error): ChangedFilesFailure => {
        const message = formatExecError(error, configs[0], {noStackTrace: true})
          .split('\n')
          .filter(line => !line.includes('Command failed:'))
          .join('\n');

        return {kind: 'changed-files-failed', message};
      });
  }

  return undefined;
}
