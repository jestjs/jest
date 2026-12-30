/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what a test file pays to import one value from a barrel file: a
 * module that re-exports thousands of others, all of which `babel-jest`
 * transforms. `cold` starts with an empty cache directory, `warm` reads the
 * files that the cold runs wrote.
 *
 * This runs the built CLI, because some costs only exist there: a test run
 * raises `Error.stackTraceLimit`, and the stacks go through the barrel file.
 *
 * To start the test, build the repo and run:
 *   node packages/jest-transform/__benchmarks__/test.mts
 *   node packages/jest-transform/__benchmarks__/test.mts 10000
 *
 * The argument is the number of re-exported modules. To compare two revisions,
 * alternate between them and rebuild each time.
 */

import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';

const RUNS = 5;

const moduleCount = Number(process.argv[2] ?? 3000);

const require = createRequire(import.meta.url);
const packages = path.resolve(import.meta.dirname, '../..');
const jestBin = path.join(packages, 'jest-cli/bin/jest.js');

const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'jest-transform-benchmark-'),
);
const cacheDirectory = path.join(root, 'cache');

function writeFixture() {
  const config = {
    cacheDirectory,
    testEnvironment: 'node',
    transform: {
      '\\.js$': [
        path.join(packages, 'babel-jest'),
        {
          babelrc: false,
          configFile: false,
          plugins: [
            require.resolve('@babel/plugin-transform-modules-commonjs'),
          ],
        },
      ],
    },
    watchman: false,
  };
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({jest: config, name: 'jest-transform-benchmark'}),
  );

  fs.mkdirSync(path.join(root, 'icons'));
  fs.writeFileSync(
    path.join(root, 'icons/createIcon.js'),
    'export default (path, name) => ({name, path});\n',
  );
  const names = Array.from({length: moduleCount}, (_, index) => `Icon${index}`);
  for (const name of names) {
    fs.writeFileSync(
      path.join(root, 'icons', `${name}.js`),
      `import createIcon from './createIcon';\nexport default createIcon('M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z', '${name}');\n`,
    );
  }
  fs.writeFileSync(
    path.join(root, 'icons/index.js'),
    names
      .map(name => `export {default as ${name}} from './${name}';\n`)
      .join(''),
  );
  fs.writeFileSync(
    path.join(root, 'barrel.test.js'),
    "import {Icon0} from './icons';\ntest('imports', () => expect(Icon0.name).toBe('Icon0'));\n",
  );
}

function runJest() {
  const start = process.hrtime.bigint();
  const result = spawnSync(process.execPath, [jestBin, '--runInBand'], {
    cwd: root,
  });
  if (result.status !== 0) {
    throw new Error(`the fixture failed to run\n${result.stderr}`);
  }
  return Number(process.hrtime.bigint() - start) / 1e6;
}

function report(name: string, samples: Array<number>) {
  samples.sort((left, right) => left - right);
  const median = samples[Math.floor(samples.length / 2)];
  console.log(
    `${name}  median ${median.toFixed(0)} ms   (samples ${samples
      .map(sample => sample.toFixed(0))
      .join(' ')})`,
  );
}

try {
  writeFixture();
  // Warms up the OS file cache.
  runJest();

  const cold = Array.from({length: RUNS}, () => {
    fs.rmSync(cacheDirectory, {recursive: true});
    return runJest();
  });
  const warm = Array.from({length: RUNS}, runJest);

  report('cold', cold);
  report('warm', warm);
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
