/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {loadConfig} = require('jest');

async function printNodeEnv() {
  const {options} = await loadConfig(JSON.parse(process.argv[2]));
  console.log(
    JSON.stringify({
      inConfig: options.globals.nodeEnv,
      inProcess: String(process.env.NODE_ENV),
    }),
  );
}
printNodeEnv().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
