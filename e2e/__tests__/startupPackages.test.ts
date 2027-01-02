/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import {skipSuiteOnJasmine} from '@jest/test-utils';
import {cleanup} from '../Utils';
import runJest from '../runJest';

// `jest-jasmine2` loads other packages.
skipSuiteOnJasmine();

const outputDirectory = path.join(tmpdir(), 'startup-packages');

beforeEach(() => {
  cleanup(outputDirectory);
  fs.mkdirSync(outputDirectory);
});
afterAll(() => cleanup(outputDirectory));

// These have another name, or are missing, on other platforms.
const isPlatformPackage = (name: string) =>
  name === 'fsevents' || name.startsWith('@unrs/resolver-binding-');

const getPackages = (args: Array<string>) => {
  const preload = path.resolve(
    __dirname,
    '../startup-packages/recordPackages.js',
  );
  const {exitCode} = runJest('startup-packages', args, {
    env: {PACKAGES_DIRECTORY: outputDirectory},
    nodeOptions: `--require=${JSON.stringify(preload)}`,
  });
  expect(exitCode).toBe(0);

  const packages = {main: new Set<string>(), worker: new Set<string>()};
  for (const file of fs.readdirSync(outputDirectory)) {
    const names = JSON.parse(
      fs.readFileSync(path.join(outputDirectory, file), 'utf8'),
    ) as Array<string>;
    const type = file.startsWith('main') ? 'main' : 'worker';
    for (const name of names) {
      if (!isPlatformPackage(name)) {
        packages[type].add(name);
      }
    }
  }
  return {
    main: [...packages.main].sort(),
    worker: [...packages.worker].sort(),
  };
};

// Each package here makes every run slower to start. If a change adds one, try
// to load it only when it's needed.
test('`--version` loads few packages', () => {
  expect(getPackages(['--version'])).toMatchSnapshot();
});

test('a run in band only loads the packages it needs', () => {
  expect(getPackages(['--runInBand', '--watchman=false'])).toMatchSnapshot();
});

test('a run with workers only loads the packages it needs', () => {
  const packages = getPackages([
    '--maxWorkers=2',
    '--watchman=false',
    // Without a limit, Jest can run so few tests in band.
    '--workerIdleMemoryLimit=2GB',
  ]);

  expect(packages.worker).not.toHaveLength(0);
  expect(packages).toMatchSnapshot();
});
