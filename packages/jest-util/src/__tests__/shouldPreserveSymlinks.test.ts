/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import shouldPreserveSymlinks from '../shouldPreserveSymlinks';

type NodeStart = {
  execArgv?: Array<string>;
  nodeOptions?: string;
  variable?: string;
};

const startNodeWith = ({
  execArgv = [],
  nodeOptions = '',
  variable = '',
}: NodeStart) => {
  jest.replaceProperty(process, 'execArgv', execArgv);
  jest.replaceProperty(process, 'env', {
    ...process.env,
    NODE_OPTIONS: nodeOptions,
    NODE_PRESERVE_SYMLINKS: variable,
  });
};

afterEach(() => {
  jest.restoreAllMocks();
});

test.each<NodeStart>([
  {variable: '1'},
  {execArgv: ['--preserve-symlinks']},
  {execArgv: ['--preserve_symlinks']},
  {nodeOptions: '--no-warnings --preserve-symlinks'},
  {nodeOptions: '"--preserve-symlinks"'},
  {execArgv: ['--preserve-symlinks'], nodeOptions: '--no-preserve-symlinks'},
])('is on with %j', nodeStart => {
  startNodeWith(nodeStart);

  expect(shouldPreserveSymlinks()).toBe(true);
});

test.each<NodeStart>([
  {},
  {variable: '2'},
  {execArgv: ['--preserve-symlinks-main']},
  {nodeOptions: '--title="a --preserve-symlinks"'},
  {execArgv: ['--no-preserve-symlinks'], variable: '1'},
  {nodeOptions: '--no_preserve_symlinks', variable: '1'},
  {execArgv: ['--no-preserve-symlinks'], nodeOptions: '--preserve-symlinks'},
])('is off with %j', nodeStart => {
  startNodeWith(nodeStart);

  expect(shouldPreserveSymlinks()).toBe(false);
});
