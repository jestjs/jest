/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import parser from 'yargs-parser';
import type {Config} from '@jest/types';
import {ValidationError} from 'jest-validate';
import {check, docs, options} from './args';

const optionsOfType = (type: string) =>
  Object.keys(options).filter(name => options[name].type === type);

const createError = (message: string) =>
  new ValidationError(
    'Invalid command line arguments',
    `  ${message.replaceAll('\n', '\n  ')}`,
    `  ${docs}`,
  );

/**
 * Parses the arguments, and throws if one is wrong. The arguments are not
 * checked if they ask for the help or the version.
 */
export default function parseArgv(rawArgv: Array<string>): Config.Argv {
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
    configuration: {'populate--': true},
    // `NaN` asks for at least one value.
    narg: Object.fromEntries(
      Object.keys(options)
        .filter(name => options[name].requiresArg)
        .map(name => [name, NaN]),
    ),
    number: optionsOfType('number'),
    string: optionsOfType('string'),
  });

  const {_: positionals, '--': afterTerminator = [], ...parsedOptions} = argv;
  const parsedArgv: Config.Argv = {
    ...parsedOptions,
    $0: 'jest',
    // The parser leaves numbers after `--` as strings, unlike the ones before.
    _: [...positionals, ...afterTerminator].map(value =>
      parser.looksLikeNumber(value) &&
      Number.isSafeInteger(Math.floor(Number(value)))
        ? Number(value)
        : value,
    ),
  };

  // `jest help` prints the help too, but `jest -- help` runs matching tests.
  if (positionals.at(-1) === 'help') {
    parsedArgv.help = true;
  }

  if (parsedArgv.help || parsedArgv.version) {
    return parsedArgv;
  }

  if (error) {
    throw createError(error.message);
  }

  for (const [name, {choices}] of Object.entries(options)) {
    if (choices === undefined || argv[name] === undefined) {
      continue;
    }
    // A repeated option is an array.
    for (const value of [argv[name]].flat()) {
      if (!choices.includes(value)) {
        throw createError(
          `The --${name} option must be one of: ${choices.join(', ')}. ` +
            `Received: ${value}`,
        );
      }
    }
  }

  try {
    check(parsedArgv);
  } catch (error) {
    throw createError((error as Error).message);
  }

  return parsedArgv;
}
