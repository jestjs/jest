/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures how long one project takes to find the tests that are related to a
 * changed file, as `--findRelatedTests` and `--onlyChanged` do. Half of the files
 * in a project are tests, one for each module.
 *
 *  - flat: the modules are in 5 layers, and each layer imports the next. This is
 *    mostly the cost of resolving the dependencies of every file.
 *  - deep: the modules are in layers of 10, so a larger project has more layers.
 *    The difference from `flat` is the cost of walking up the graph.
 *  - unaffected: the changed file is in another project. This must cost next to
 *    nothing, whatever the size of the project.
 *
 * In `flat` and `deep`, the changed file is in the last layer. Its own test and
 * the tests of all other layers are related to it.
 *
 * Every search starts with an empty resolver cache, as the only search of a run
 * does. The files are in the OS file cache. The crawl is not measured.
 *
 * To start the test, run `yarn build:js`, then:
 *   node --allow-natives-syntax packages/jest-resolve-dependencies/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import * as os from 'node:os';
import * as path from 'node:path';
import {Suite} from 'bench-node';
import fs from 'graceful-fs';
import {makeProjectConfig} from '@jest/test-utils';
import Resolver from 'jest-resolve';
import {DependencyResolver} from 'jest-resolve-dependencies';
import Runtime from 'jest-runtime';
import {buildSnapshotResolver} from 'jest-snapshot';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const FILE_COUNTS = [1000, 8000];
const FLAT_LAYER_COUNT = 5;
const DEEP_LAYER_SIZE = 10;

const isTest = (file: string) => file.endsWith('.test.js');

function writeProject(root: string, layerCount: number, layerSize: number) {
  const packageDirectory = path.join(root, 'node_modules', 'some-package');
  fs.mkdirSync(packageDirectory, {recursive: true});
  fs.writeFileSync(path.join(packageDirectory, 'index.js'), '');

  const relatedTests: Array<string> = [];
  for (let layer = 0; layer < layerCount; layer++) {
    const directory = path.join(root, `layer${layer}`);
    fs.mkdirSync(directory);
    const isLastLayer = layer === layerCount - 1;

    for (let index = 0; index < layerSize; index++) {
      const imports = ['node:path', 'some-package'];
      if (!isLastLayer) {
        imports.push(
          `../layer${layer + 1}/module0`,
          `../layer${layer + 1}/module${index}`,
        );
      }
      fs.writeFileSync(
        path.join(directory, `module${index}.js`),
        imports.map(name => `require('${name}');\n`).join(''),
      );

      const test = path.join(directory, `module${index}.test.js`);
      fs.writeFileSync(test, `require('./module${index}');\n`);
      if (!isLastLayer || index === 0) {
        relatedTests.push(test);
      }
    }
  }

  return {
    changedFile: path.join(root, `layer${layerCount - 1}`, 'module0.js'),
    relatedTests,
  };
}

async function createSearch(root: string, fileCount: number) {
  const config = makeProjectConfig({
    cacheDirectory: path.join(root, 'cache'),
    moduleDirectories: ['node_modules'],
    rootDir: root,
    roots: [root],
  });
  const {hasteFS, moduleMap} = await Runtime.createContext(config, {
    maxWorkers: 1,
    watchman: false,
  });
  assert.strictEqual(hasteFS.getAllFiles().length, fileCount);
  const snapshotResolver = await buildSnapshotResolver(config);

  return (changedFile: string) => {
    Resolver.clearDefaultResolverCache();
    return new DependencyResolver(
      Runtime.createResolver(config, moduleMap),
      hasteFS,
      snapshotResolver,
    ).resolveInverse(new Set([changedFile]), isTest);
  };
}

async function addBenchmarks(suite: Suite, root: string, fileCount: number) {
  const moduleCount = fileCount / 2;
  const flatRoot = path.join(root, `flat${fileCount}`);
  const deepRoot = path.join(root, `deep${fileCount}`);
  const flat = writeProject(
    flatRoot,
    FLAT_LAYER_COUNT,
    moduleCount / FLAT_LAYER_COUNT,
  );
  const deep = writeProject(
    deepRoot,
    moduleCount / DEEP_LAYER_SIZE,
    DEEP_LAYER_SIZE,
  );
  const searchFlat = await createSearch(flatRoot, fileCount);
  const searchDeep = await createSearch(deepRoot, fileCount);

  assert.deepStrictEqual(
    searchFlat(flat.changedFile).sort(),
    flat.relatedTests.sort(),
  );
  assert.deepStrictEqual(
    searchDeep(deep.changedFile).sort(),
    deep.relatedTests.sort(),
  );
  assert.deepStrictEqual(searchFlat(deep.changedFile), []);

  suite.add(`flat, ${fileCount} files`, () => {
    searchFlat(flat.changedFile);
  });
  suite.add(`deep, ${fileCount} files`, () => {
    searchDeep(deep.changedFile);
  });
  suite.add(`unaffected, ${fileCount} files`, () => {
    searchFlat(deep.changedFile);
  });
}

// The resolver returns real paths, and the macOS temporary directory is a symlink.
const temporaryDirectory = fs.realpathSync.native(
  fs.mkdtempSync(
    path.join(os.tmpdir(), 'jest-resolve-dependencies-benchmark-'),
  ),
);

try {
  const suite = new Suite({reporter: createTableReporter('ms')});
  for (const fileCount of FILE_COUNTS) {
    await addBenchmarks(suite, temporaryDirectory, fileCount);
  }
  await suite.run();
} finally {
  fs.rmSync(temporaryDirectory, {force: true, recursive: true});
}
