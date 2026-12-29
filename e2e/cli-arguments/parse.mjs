/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {buildArgv} from 'jest-cli';

const commandLines = JSON.parse(process.argv[2]);
const results = [];
for (const args of commandLines) {
  results.push(await buildArgv(args));
}

console.log(JSON.stringify(results));
