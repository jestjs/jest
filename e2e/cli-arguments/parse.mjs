/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {registerHooks} from 'node:module';
import {buildArgv, yargsOptions} from 'jest-cli';

// Parses each command line with Jest, and then with `yargs` for comparison.
const commandLines = JSON.parse(process.argv[2]);

let didLoadYargs = false;
registerHooks({
  resolve(specifier, context, nextResolve) {
    didLoadYargs ||= specifier === 'yargs';
    return nextResolve(specifier, context);
  },
});

const jest = [];
for (const args of commandLines) {
  jest.push(await buildArgv(args));
}

const didJestLoadYargs = didLoadYargs;
const {default: yargs} = await import('yargs');

const expected = commandLines.map(args => {
  const argv = yargs(args).alias('help', 'h').options(yargsOptions).parse();
  return Object.fromEntries(
    Object.entries({...argv, $0: 'jest'}).filter(([key]) => !key.includes('-')),
  );
});

console.log(JSON.stringify({didJestLoadYargs, expected, jest}));
