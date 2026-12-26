/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {Worker} from 'node:worker_threads';
import * as fs from 'graceful-fs';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';

let directory: string;
let file: string;
let transformer: string;

beforeEach(() => {
  directory = fs.realpathSync(
    fs.mkdtempSync(path.join(tmpdir(), 'jest-shared-transforms-')),
  );
  file = path.join(directory, 'file.js');
  transformer = path.join(directory, 'transformer.js');
  fs.writeFileSync(file, 'original');
  fs.writeFileSync(
    transformer,
    `module.exports = {
      process(content) {
        require('node:fs').appendFileSync(__dirname + '/calls', '.');
        if (content === 'broken') throw new Error('cannot transform');
        return {code: 'transformed by this worker'};
      },
    };`,
  );
});

afterEach(() => {
  fs.rmSync(directory, {force: true, recursive: true});
});

// Loaded again each time, since workers don't share transforms in memory.
const createWorkerTransformer = async (cache = true) => {
  jest.resetModules();
  const {createScriptTransformer} =
    require('../ScriptTransformer') as typeof import('../ScriptTransformer');
  const scriptTransformer = await createScriptTransformer(
    makeProjectConfig({
      cache,
      cacheDirectory: path.join(directory, 'cache'),
      id: 'shared-transforms',
      rootDir: directory,
      transform: [[String.raw`\.js$`, transformer, {}]],
    }),
    new Map(),
  );
  const options = {
    ...makeGlobalConfig({collectCoverage: false}),
    changedFiles: undefined,
    sourcesRelatedToTestsInChangedFiles: undefined,
    supportsDynamicImport: false,
    supportsExportNamespaceFrom: false,
    supportsStaticESM: false,
    supportsTopLevelAwait: false,
  };
  return () => scriptTransformer.transform(file, options).code;
};

const transformCalls = () =>
  fs.readFileSync(path.join(directory, 'calls'), 'utf8').length;

const cacheFiles = () =>
  fs
    .readdirSync(path.join(directory, 'cache'), {
      encoding: 'utf8',
      recursive: true,
    })
    .map(name => path.join(directory, 'cache', name))
    .filter(name => fs.statSync(name).isFile());

test('uses the result of the worker that is transforming the file', async () => {
  // Find the cache file, then put it back in the state of a transform that
  // another worker has started.
  (await createWorkerTransformer())();
  const [cacheFile] = cacheFiles();
  const cached = fs.readFileSync(cacheFile, 'utf8');
  fs.rmSync(cacheFile);
  fs.writeFileSync(`${cacheFile}.claim`, '');
  const transform = await createWorkerTransformer();

  const otherWorker = new Worker(
    `const fs = require('node:fs');
     const {parentPort, workerData} = require('node:worker_threads');
     parentPort.postMessage('ready');
     setTimeout(() => {
       fs.writeFileSync(workerData.claim, workerData.cached);
       fs.renameSync(workerData.claim, workerData.cacheFile);
     }, 5);`,
    {
      eval: true,
      workerData: {cacheFile, cached, claim: `${cacheFile}.claim`},
    },
  );
  await new Promise(resolve => otherWorker.once('message', resolve));

  expect(transform()).toBe('transformed by this worker');
  expect(transformCalls()).toBe(1);
  await otherWorker.terminate();
});

test('transforms the file when a claim was left behind', async () => {
  (await createWorkerTransformer())();
  const [cacheFile] = cacheFiles();
  fs.rmSync(cacheFile);
  fs.writeFileSync(`${cacheFile}.claim`, '');

  expect((await createWorkerTransformer())()).toBe(
    'transformed by this worker',
  );
  expect(transformCalls()).toBe(2);

  // The result is cached, so the leftover claim is not looked at again.
  (await createWorkerTransformer())();
  expect(transformCalls()).toBe(2);
});

test('releases the claim when the transform fails', async () => {
  fs.writeFileSync(file, 'broken');

  const transform = await createWorkerTransformer();

  expect(transform).toThrow('cannot transform');
  expect(cacheFiles()).toEqual([]);
});

test('does not claim files when the cache is off', async () => {
  const transform = await createWorkerTransformer(false);

  expect(transform()).toBe('transformed by this worker');
  expect(cacheFiles()).toEqual([]);
});
