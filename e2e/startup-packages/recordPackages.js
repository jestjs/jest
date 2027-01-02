/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Writes the packages that each process has loaded to a file when it exits.
const fs = require('node:fs');
const path = require('node:path');

const getPackageName = file => {
  const [, name] =
    /.*[/\\]node_modules[/\\]((?:@[^/\\]+[/\\])?[^/\\]+)/.exec(file) ?? [];
  return name?.replace('\\', '/');
};

// Jest stops a worker that takes too long to exit.
process.on('SIGTERM', () => process.exit());

process.on('exit', () => {
  const packages = new Set(Object.keys(require.cache).map(getPackageName));
  packages.delete(undefined);
  const type = process.send ? 'worker' : 'main';
  fs.writeFileSync(
    path.join(process.env.PACKAGES_DIRECTORY, `${type}-${process.pid}.json`),
    JSON.stringify([...packages]),
  );
});
