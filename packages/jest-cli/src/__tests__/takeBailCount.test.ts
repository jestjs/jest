/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import takeBailCount from '../takeBailCount';

test.each([
  [['--bail=2'], 2, ['--bail=true']],
  [['--bail', '2'], 2, ['--bail=true']],
  [['-b', '2'], 2, ['--bail=true']],
  [['-b2'], 2, ['--bail=true']],
  [['-b=2'], 2, ['--bail=true']],
  [['--bail=0'], 0, ['--bail=true']],
  [['--bail=2', '--bail=3'], 3, ['--bail=true', '--bail=true']],
  [['--bail', '2', 'foo'], 2, ['--bail=true', 'foo']],
  [['--bail=2', 'false'], 2, ['--bail=true', 'false']],
  [['--bail', '--bail=2'], 2, ['--bail', '--bail=true']],
  [
    ['-i', '--bail', '2', '--', '--bail=3'],
    2,
    ['-i', '--bail=true', '--', '--bail=3'],
  ],
])('takes the number from %j', (rawArgv, bail, args) => {
  expect(takeBailCount(rawArgv)).toEqual({args, bail});
});

test.each([
  [['--bail']],
  [['--bail', 'foo']],
  [['--bail', '2foo']],
  [['--bail', 'foo', '2']],
  [['--bail', '--', '2']],
  [['--bail=true']],
  [['--bail=2.5']],
  [['--bails=2']],
  [['2']],
])('leaves %j as it is', rawArgv => {
  expect(takeBailCount(rawArgv)).toEqual({args: rawArgv, bail: undefined});
});

test.each([
  [['--bail=2', '--bail']],
  [['--bail=2', '--bail', 'foo']],
  [['--bail=2', '-b=false']],
])('ignores the number if a later option has none: %j', rawArgv => {
  expect(takeBailCount(rawArgv)).toEqual({
    args: ['--bail=true', ...rawArgv.slice(1)],
    bail: undefined,
  });
});
