/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import parser from 'yargs-parser';
import type {Config} from '@jest/types';
import {check, checkBooleanValues, options} from './args';

const optionsOfType = (type: string) =>
  Object.keys(options).filter(name => options[name].type === type);

/**
 * Parses the arguments with the parser of `yargs`, which loads much faster than
 * `yargs` itself. Returns `null` if `yargs` has something to print: the help,
 * the version or an error.
 */
export default function parseValidArgv(
  rawArgv: Array<string>,
): Config.Argv | null {
  const {argv, error} = parser.detailed(rawArgv, {
    alias: {
      // An option without an alias has to be here too. That makes the parser
      // accept `--test-match` for `testMatch`.
      ...Object.fromEntries(
        Object.entries(options).map(([name, {alias = []}]) => [name, alias]),
      ),
      help: 'h',
    },
    array: optionsOfType('array').map(key => ({key, string: true})),
    boolean: [...optionsOfType('boolean'), 'help', 'version'],
    // `NaN` is how `yargs` asks for at least one value.
    narg: Object.fromEntries(
      Object.keys(options)
        .filter(name => options[name].requiresArg)
        .map(name => [name, NaN]),
    ),
    number: optionsOfType('number'),
    string: optionsOfType('string'),
  });

  const hasInvalidChoice = Object.entries(options).some(
    ([name, {choices}]) =>
      choices !== undefined &&
      argv[name] !== undefined &&
      [argv[name]].flat().some(value => !choices.includes(value)),
  );

  // `yargs` prints the help for `jest help` too.
  const wantsHelp = argv.help || argv._.includes('help');
  // Set by the script that `yargs` generates for shell completion.
  const wantsCompletions = 'get-yargs-completions' in argv;

  if (
    error ||
    hasInvalidChoice ||
    wantsHelp ||
    wantsCompletions ||
    argv.version
  ) {
    return null;
  }

  const validArgv: Config.Argv = {
    ...argv,
    $0: 'jest',
    // The parser leaves numbers after `--` as strings, but `yargs` does not.
    _: argv._.map(value =>
      parser.looksLikeNumber(value) &&
      Number.isSafeInteger(Math.floor(Number(value)))
        ? Number(value)
        : value,
    ),
  };

  try {
    checkBooleanValues(rawArgv);
    check(validArgv);
  } catch {
    return null;
  }

  return validArgv;
}
