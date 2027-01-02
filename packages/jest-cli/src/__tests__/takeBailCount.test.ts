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
  [['-ib', '2'], 2, ['-i', '--bail=true']],
  [['-ib2'], 2, ['-i', '--bail=true']],
  [['-ib=2'], 2, ['-i', '--bail=true']],
  [['-b"2"'], 2, ['--bail=true']],
  [["--bail='2'"], 2, ['--bail=true']],
  [['-ib="2"'], 2, ['-i', '--bail=true']],
  [['-iob', '2', 'false'], 2, ['-io', '--bail=true', 'false']],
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
  [['--bail=true', '2']],
  [['-nb', '2']],
  [["--bail='false'"]],
  [['--bails=2']],
  [['--bail2']],
  [['-ib=false']],
  [['-ib']],
  [['-ib', 'foo']],
  [['-bi', '2']],
  [['-bi-1']],
  [['2']],
])('leaves %j as it is', rawArgv => {
  expect(takeBailCount(rawArgv)).toEqual({args: rawArgv, bail: undefined});
});

test.each([
  [['--bail=2', '--bail']],
  [['--bail=2', '--bail', 'foo']],
  [['--bail=2', '-b=false']],
  [['--bail=2', '-ib=false']],
  [['--bail=0', '-ib']],
  [['--bail=0', '-bi']],
])('ignores the number if a later option has none: %j', rawArgv => {
  expect(takeBailCount(rawArgv)).toEqual({
    args: ['--bail=true', ...rawArgv.slice(1)],
    bail: undefined,
  });
});

test('keeps the number before options that only look similar', () => {
  expect(takeBailCount(['--bail=2', '-i', '-tb', '--verbose', 'b']).bail).toBe(
    2,
  );
});

test.each([
  ['--bail=', ''],
  ["--bail='2", "'2"],
  ['--bail=1\n2', '1\n2'],
  ['--bail.foo=1', '--bail.foo=1'],
  ['--bail.foo', '--bail.foo'],
  ['-ib.foo=1', '-ib.foo=1'],
  ['--bail=oops', 'oops'],
  ['--bail=2.5', '2.5'],
  ['--bail=-1', '-1'],
  ['-b=2x', '2x'],
  ['-ib2x', '2x'],
  ['-b-1', '-1'],
  ['-ib-1', '-1'],
  ['-b-i', '-i'],
  ['-b-', '-'],
  ['-ib=', ''],
])('rejects %s', (arg, value) => {
  expect(takeBailCount(['-i', arg])).toEqual({
    args: ['-i', arg],
    error: `The --bail option must be a number, true or false, but received ${JSON.stringify(value)}.`,
  });
});
