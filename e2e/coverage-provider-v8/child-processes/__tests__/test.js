/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {execFileSync, execSync, spawnSync} = require('child_process');
const {once} = require('events');
const path = require('path');
const {Worker} = require('worker_threads');
const shared = require('../shared');

const resolve = name => path.join(__dirname, '..', name);

test('child processes', () => {
  // A test cannot see or lose the variable that collects the coverage
  expect(process.env.NODE_V8_COVERAGE).toBeUndefined();

  expect(shared('test')).toBe('from the test');
  execFileSync(process.execPath, [resolve('shared.js'), 'child'], {env: {}});
  execSync(`"${process.execPath}" "${resolve('spawned.js')}"`);
  execFileSync(process.execPath, [resolve('typed.mts')]);
  execFileSync(process.execPath, [resolve('common.cts')]);
  expect(
    spawnSync(process.execPath, [
      '--require',
      resolve('register.js'),
      resolve('compiled.custom'),
    ]).status,
  ).toBe(0);
});

test('worker threads', async () => {
  const [exitCode] = await once(new Worker(resolve('thread.js')), 'exit');
  expect(exitCode).toBe(0);
});
