/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {makeProjectConfig} from '@jest/test-utils';
import getConfigsOfProjectsToRun from '../getConfigsOfProjectsToRun';

const named = (name: string) =>
  makeProjectConfig({displayName: {color: 'white', name}});
const unit = named('unit');
const integration = named('integration');
const unnamed = makeProjectConfig();

const run = (
  configs: Array<typeof unit>,
  selectProjects?: Array<string>,
  ignoreProjects?: Array<string>,
) => getConfigsOfProjectsToRun(configs, {ignoreProjects, selectProjects});

test('returns the selected projects', () => {
  const configs = [unit, integration, unnamed];

  expect(run(configs)).toEqual(configs);
  expect(run(configs, ['unit'])).toEqual([unit]);
  expect(run(configs, ['unit', 'integration'], ['unit'])).toEqual([
    integration,
  ]);
});

test('ignores unknown names in `ignoreProjects`', () => {
  expect(run([unit, integration], undefined, ['other', 'unit'])).toEqual([
    integration,
  ]);
});

test('throws for names that no project has', () => {
  expect(() =>
    run([unit, integration, unnamed], ['unit', 'integraton', 'e2e']),
  ).toThrow(
    '--selectProjects has a name that no project has: "integraton", "e2e". The projects are named "unit", "integration".',
  );
});

test('throws if no project has a name', () => {
  expect(() => run([unnamed], ['unit'])).toThrow(
    '--selectProjects has a name that no project has: "unit". No project has a `displayName`.',
  );
});
