/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {parseArgs} from 'node:util';
import type {Config} from '@jest/types';
import {ValidationError} from 'jest-validate';
import {check, docs, options} from './args';

const toDashed = (name: string) =>
  name.replaceAll(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

const isNegativeNumber = (value: string) => /^-\.?\d/.test(value);

const createError = (message: string) =>
  new ValidationError(
    'Invalid command line arguments',
    `  ${message}`,
    `  ${docs}`,
  );

// All the names of each option: `testMatch`, `test-match` and long aliases.
const optionNames = new Map<string, string>();
const parserOptions: Record<
  string,
  {short?: string; type: 'boolean' | 'string'}
> = {};

for (const [name, {alias, type}] of [
  ...Object.entries(options),
  ['help', {alias: 'h', type: 'boolean'}] as const,
  ['version', {alias: undefined, type: 'boolean'}] as const,
]) {
  const names = [name, toDashed(name)];
  if (alias && alias.length > 1) {
    names.push(alias);
  }
  for (const optionName of names) {
    optionNames.set(optionName, name);
    parserOptions[optionName] = {
      type: type === 'boolean' ? 'boolean' : 'string',
    };
  }
  if (alias?.length === 1) {
    parserOptions[name].short = alias;
  }
}

const shortNames = new Map(
  Object.entries(parserOptions).flatMap(([name, {short}]) =>
    short ? [[short, name] as const] : [],
  ),
);

// Node doesn't support `=` after a short name, so `-iw=2` becomes
// `-i --maxWorkers=2`.
const expandShortNames = (rawArgv: Array<string>) => {
  const end = rawArgv.indexOf('--');
  return rawArgv.flatMap((arg, index) => {
    const [, otherNames, shortName, value] =
      /^-([a-z]*)([a-z])=(.*)$/s.exec(arg) ?? [];
    const name = shortNames.get(shortName);
    if (name === undefined || (end !== -1 && index > end)) {
      return [arg];
    }
    return [...(otherNames ? [`-${otherNames}`] : []), `--${name}=${value}`];
  });
};

/**
 * Parses the command line with the parser of Node, and adds what it doesn't
 * support: lists (`--testMatch a b`), dashed names (`--test-match`), numbers,
 * and booleans with a value (`--ci false`).
 */
export default function parseArgv(rawArgv: Array<string>): Config.Argv {
  const argv: Config.Argv = {$0: 'jest', _: []};
  const {tokens} = parseArgs({
    allowPositionals: true,
    args: expandShortNames(rawArgv),
    options: parserOptions,
    strict: false,
    tokens: true,
  });

  let currentList: Array<string> | undefined;
  let currentBoolean: string | undefined;

  for (const token of tokens) {
    if (token.kind === 'positional') {
      if (currentList) {
        currentList.push(token.value);
      } else if (currentBoolean && /^(?:true|false)$/.test(token.value)) {
        argv[currentBoolean] = token.value === 'true';
      } else {
        argv._.push(token.value);
      }
      currentBoolean = undefined;
      continue;
    }

    currentList = undefined;
    currentBoolean = undefined;
    if (token.kind === 'option-terminator') {
      continue;
    }

    const name = optionNames.get(token.name);

    if (name === undefined) {
      const negatedName =
        token.value === undefined && token.name.startsWith('no-')
          ? optionNames.get(token.name.slice(3))
          : undefined;
      const parentName = optionNames.get(token.name.split('.', 1)[0]);

      if (negatedName) {
        argv[negatedName] = false;
      } else if (parentName) {
        throw createError(
          `${token.rawName} is not supported, because it has a dot. ` +
            `Pass an object to --${parentName} as JSON instead.`,
        );
      } else {
        // `validateCLIOptions` rejects it.
        argv[token.name] = token.value ?? true;
      }
      continue;
    }

    // Only `help` and `version` are not in `options`.
    const type = options[name]?.type ?? parserOptions[name].type;

    if (type === 'boolean') {
      argv[name] = token.value === undefined || token.value === 'true';
      if (token.value === undefined) {
        currentBoolean = name;
      }
      continue;
    }

    const {value} = token;
    if (
      value === undefined ||
      (!token.inlineValue && value.startsWith('-') && !isNegativeNumber(value))
    ) {
      throw createError(`The --${name} option requires a value.`);
    }

    if (type === 'array') {
      currentList = [...((argv[name] as Array<string>) ?? []), value];
      argv[name] = currentList;
    } else if (name === 'collectCoverageFrom' && name in argv) {
      // Takes one value, so that a test pattern can follow it, but it can be
      // repeated.
      argv[name] = [argv[name] as string | Array<string>, value].flat();
    } else {
      argv[name] = type === 'number' ? Number(value) : value;
    }
  }

  // The aliases are part of the result of `buildArgv`.
  for (const [name, {alias}] of Object.entries(options)) {
    if (alias && name in argv) {
      argv[alias] = argv[name];
    }
  }

  if (argv.help || argv.version) {
    return argv;
  }

  for (const [name, {choices}] of Object.entries(options)) {
    if (
      choices &&
      typeof argv[name] === 'string' &&
      !choices.includes(argv[name])
    ) {
      throw createError(
        `The --${name} option must be one of: ${choices.join(', ')}. ` +
          `Received: ${argv[name]}`,
      );
    }
  }

  try {
    check(argv);
  } catch (error) {
    throw createError((error as Error).message.replaceAll('\n', '\n  '));
  }

  return argv;
}
