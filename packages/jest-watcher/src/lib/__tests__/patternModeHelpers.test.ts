/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import chalk from 'chalk';

const {TERM_PROGRAM} = process.env;

afterEach(() => {
  if (TERM_PROGRAM === undefined) {
    delete process.env.TERM_PROGRAM;
  } else {
    process.env.TERM_PROGRAM = TERM_PROGRAM;
  }
});

test.each([
  ['Apple_Terminal', '\u001B7', '\u001B8'],
  ['iTerm.app', '\u001B[s', '\u001B[u'],
])('writes the pattern and the caret in %s', (terminal, save, restore) => {
  process.env.TERM_PROGRAM = terminal;
  const pipe = {write: jest.fn()} as unknown as NodeJS.WritableStream;

  jest.isolateModules(() => {
    const {printPatternCaret, printRestoredPatternCaret} =
      require('../patternModeHelpers') as typeof import('../patternModeHelpers');
    printPatternCaret('abc', pipe);
    printRestoredPatternCaret('abc', 7, pipe);
  });

  expect(jest.mocked(pipe.write).mock.calls).toEqual([
    ['\u001B[J'],
    [`${chalk.dim(' pattern \u203A')} abc`],
    [save],
    // Row 7, right after the 14 characters of the text.
    ['\u001B[7;15H'],
    [restore],
  ]);
});
