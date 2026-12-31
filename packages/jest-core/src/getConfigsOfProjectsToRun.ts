/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Config} from '@jest/types';
import {isNonNullable} from 'jest-util';
import {ValidationError} from 'jest-validate';
import getProjectDisplayName from './getProjectDisplayName';

export default function getConfigsOfProjectsToRun(
  projectConfigs: Array<Config.ProjectConfig>,
  opts: {
    ignoreProjects: Array<string> | undefined;
    selectProjects: Array<string> | undefined;
  },
): Array<Config.ProjectConfig> {
  throwForUnknownProjects(projectConfigs, opts.selectProjects);

  const projectFilter = createProjectFilter(opts);
  return projectConfigs.filter(config => {
    const name = getProjectDisplayName(config);
    return projectFilter(name);
  });
}

function throwForUnknownProjects(
  projectConfigs: Array<Config.ProjectConfig>,
  selectProjects: Array<string> | undefined,
) {
  const names = projectConfigs.map(getProjectDisplayName).filter(isNonNullable);
  const unknownNames = selectProjects?.filter(name => !names.includes(name));

  if (!unknownNames?.length) {
    return;
  }

  const list = (values: Array<string>) =>
    values.map(value => `"${value}"`).join(', ');
  const knownNames =
    names.length > 0
      ? `The projects are named ${list(names)}.`
      : 'No project has a `displayName`.';
  throw new ValidationError(
    'Unknown project',
    `--selectProjects has a name that no project has: ${list(unknownNames)}. ${knownNames}`,
  );
}

const always = () => true;

function createProjectFilter(opts: {
  ignoreProjects: Array<string> | undefined;
  selectProjects: Array<string> | undefined;
}) {
  const {selectProjects, ignoreProjects} = opts;

  const selected = selectProjects
    ? (name: string | undefined) => name && selectProjects.includes(name)
    : always;

  const notIgnore = ignoreProjects
    ? (name: string | undefined) => !(name && ignoreProjects.includes(name))
    : always;

  function test(name: string | undefined) {
    return selected(name) && notIgnore(name);
  }

  return test;
}
