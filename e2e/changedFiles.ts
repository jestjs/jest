/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {sync as spawnSync} from 'execa';
import type {ChangedFiles, Repos} from 'jest-changed-files';

type Options = {
  changedSince?: string;
  lastCommit?: boolean;
  withAncestor?: boolean;
};

const SCRIPT = `
  const [file, name, args] = process.argv.slice(1);
  require(file)
    [name](...JSON.parse(args))
    .then(result => {
      const toArray = (_key, value) => value instanceof Set ? [...value] : value;
      console.log(JSON.stringify(result, toArray));
    });
`;

// `jest-changed-files` depends on an ES module, which a test can only load with
// `--experimental-vm-modules`. So call it in a separate process.
const call = (
  name: string,
  args: Array<unknown>,
  env?: Record<string, string>,
) => {
  const file = require.resolve('jest-changed-files');
  const {stdout} = spawnSync(
    process.execPath,
    ['-e', SCRIPT, file, name, JSON.stringify(args)],
    {env, timeout: 30_000},
  );
  return JSON.parse(stdout);
};

const toRepos = ({git, hg, sl}: Record<keyof Repos, Array<string>>): Repos => ({
  git: new Set(git),
  hg: new Set(hg),
  sl: new Set(sl),
});

export const findRepos = (
  roots: Array<string>,
  env?: Record<string, string>,
): Repos => toRepos(call('findRepos', [roots], env));

export const getChangedFilesForRoots = (
  roots: Array<string>,
  options: Options,
): ChangedFiles => {
  const {changedFiles, repos} = call('getChangedFilesForRoots', [
    roots,
    options,
  ]);
  return {changedFiles: new Set(changedFiles), repos: toRepos(repos)};
};
