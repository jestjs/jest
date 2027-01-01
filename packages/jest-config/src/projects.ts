/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {glob} from 'glob';
import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';
import {JEST_CONFIG_EXT_ORDER} from './constants';
import {_replaceRootDirTags} from './utils';

export type ProjectEntry = string | Config.InitialProjectOptions;

export const expandProjects = (
  projects: Array<ProjectEntry>,
  rootDir: string,
  cwd?: string,
): Array<ProjectEntry> =>
  projects.flatMap<ProjectEntry>(project => {
    if (typeof project !== 'string') {
      // Not wrapped, so that a nested list is flattened.
      return project;
    }
    const projectPath = _replaceRootDirTags(rootDir, project);
    // Project can be specified as globs. If a glob matches any files,
    // We expand it to these paths. If not, we keep the original path
    // for the future resolution.
    const globMatches = glob.sync(projectPath, {
      cwd,
      windowsPathsNoEscape: true,
    });
    return globMatches.length > 0 ? globMatches : [projectPath];
  });

// A glob in `projects` can match files that are not configs. They are ignored.
export const canBeProject = (root: string, cwd = process.cwd()): boolean => {
  const absoluteRoot = path.resolve(cwd, root);
  return (
    !fs.existsSync(absoluteRoot) ||
    fs.lstatSync(absoluteRoot).isDirectory() ||
    JEST_CONFIG_EXT_ORDER.some(ext => root.endsWith(ext))
  );
};
