/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import chalk from 'chalk';
import exit from 'exit-x';
import type {Config} from '@jest/types';
import {deprecationEntries, initialOptions} from 'jest-config';
import {clearLine, tryRealpath} from 'jest-util';
import {validateCLIOptions} from 'jest-validate';
import * as args from './args';
import parseValidArgv from './parseValidArgv';
import readResultsAndExit from './readResultsAndExit';
import takeBailCount from './takeBailCount';

export async function run(
  maybeArgv?: Array<string>,
  project?: string,
): Promise<void> {
  return runAndExit(false, maybeArgv, project);
}

/** @internal */
export async function runFromBin(): Promise<void> {
  return runAndExit(true);
}

async function runAndExit(
  ownsProcess: boolean,
  maybeArgv?: Array<string>,
  project?: string,
): Promise<void> {
  let core: typeof import('@jest/core') | undefined;
  try {
    const argv = await buildArgv(maybeArgv);
    const projects = getProjectListFromCLIArgs(argv, project);

    core = require('@jest/core') as typeof import('@jest/core');
    const {results, globalConfig} = await core.runCLI(argv, projects);
    readResultsAndExit(results, globalConfig, ownsProcess);
  } catch (error: any) {
    if (!core?.isPrintedError(error)) {
      clearLine(process.stderr);
      clearLine(process.stdout);
      if (error?.stack) {
        console.error(chalk.red(error.stack));
      } else {
        console.error(chalk.red(error));
      }
    }

    exit(1);
    throw error;
  }
}

// Prints the help, the version, or what is wrong with the arguments.
async function parseWithYargs(
  rawArgv: Array<string>,
  bailError?: string,
): Promise<Config.Argv> {
  // `--version` and `--help` exit while parsing, before `@jest/core` is needed.
  const {version: coreVersion} = require('@jest/core/package.json') as {
    version: string;
  };
  const version =
    coreVersion +
    (__dirname.includes(`packages${path.sep}jest-cli`) ? '-dev' : '');
  const {default: yargs} = await import('yargs');

  return yargs(rawArgv)
    .usage(args.usage)
    .version(version)
    .alias('help', 'h')
    .options(args.options)
    .epilogue(args.docs)
    .check(argv => {
      if (bailError) {
        throw new Error(bailError);
      }
      args.checkBooleanValues(rawArgv);
      return args.check(argv as Config.Argv);
    })
    .parse();
}

export async function buildArgv(
  maybeArgv?: Array<string>,
): Promise<Config.Argv> {
  const rawArgv: Array<string> = maybeArgv || process.argv.slice(2);
  const {args: argvWithoutCount, bail, error} = takeBailCount(rawArgv);
  let argv = error ? null : parseValidArgv(argvWithoutCount);
  argv ??= await parseWithYargs(argvWithoutCount, error);

  // Not after `--no-bail`.
  if (bail !== undefined && argv.bail) {
    argv.bail = bail;
    argv.b = bail;
  }

  // maxWorkers is a scalar option, so repeated values should use the last one.
  if (Array.isArray(argv.maxWorkers)) {
    argv.maxWorkers = argv.maxWorkers.at(-1) as string;
  }

  validateCLIOptions(argv, {
    // Config options work as arguments too, even if `--help` does not list them.
    ...Object.fromEntries(Object.keys(initialOptions).map(name => [name, {}])),
    ...args.options,
    deprecationEntries,
  });

  // strip dashed args
  return Object.keys(argv).reduce<Config.Argv>(
    (result, key) => {
      if (!key.includes('-')) {
        result[key] = argv[key];
      }
      return result;
    },
    {$0: argv.$0, _: argv._},
  );
}

const getProjectListFromCLIArgs = (argv: Config.Argv, project?: string) => {
  const projects = argv.projects ?? [];

  if (project) {
    projects.push(project);
  }

  if (projects.length === 0 && process.platform === 'win32') {
    try {
      projects.push(tryRealpath(process.cwd()));
    } catch {
      // do nothing, just catch error
      // process.binding('fs').realpath can throw, e.g. on mapped drives
    }
  }

  if (projects.length === 0) {
    projects.push(process.cwd());
  }

  return projects;
};
