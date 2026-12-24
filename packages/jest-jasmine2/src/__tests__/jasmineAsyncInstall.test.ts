/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {setFlagsFromString} from 'node:v8';
import {runInNewContext} from 'node:vm';
import type {Config, Global} from '@jest/types';
import jasmineAsyncInstall from '../jasmineAsyncInstall';

type AsyncFn = () => Promise<void>;

async function collectGarbage() {
  // A `WeakRef` keeps its target alive until the current job ends.
  await new Promise(resolve => setImmediate(resolve));

  const isGarbageCollectorHidden = globalThis.gc == null;
  setFlagsFromString('--expose-gc');
  runInNewContext('gc')();
  if (isGarbageCollectorHidden) {
    setFlagsFromString('--no-expose-gc');
  }
}

function installWithFakeEnv() {
  const registered: Array<unknown> = [];
  const register = (...args: Array<unknown>) => {
    registered.push(...args);
  };
  const env = {
    afterAll: register,
    afterEach: register,
    beforeAll: register,
    beforeEach: register,
    fit: register,
    it: register,
  };

  jasmineAsyncInstall(
    {maxConcurrency: 1} as Config.GlobalConfig,
    {fit: {}, it: {}, jasmine: {getEnv: () => env}} as unknown as Global.Global,
  );

  return {
    env: env as unknown as {
      beforeEach: (fn: AsyncFn) => void;
      it: (name: string, fn: AsyncFn) => void;
    },
    registered,
  };
}

// A closure created next to `captured` would share its scope and retain it.
const asyncFn: AsyncFn = async () => {};

function registerFromClosure(register: () => void) {
  const captured = {};
  const registerWithCaptured = () => {
    void captured;
    register();
  };
  registerWithCaptured();

  return new WeakRef(captured);
}

it('does not retain the closures that registered a test', async () => {
  const {env, registered} = installWithFakeEnv();
  const captured = registerFromClosure(() => env.it('test', asyncFn));

  await collectGarbage();

  expect(captured.deref()).toBeUndefined();
  expect(registered).toEqual(['test', expect.any(Function), undefined]);
});

it('does not retain the closures that registered a hook', async () => {
  const {env, registered} = installWithFakeEnv();
  const captured = registerFromClosure(() => env.beforeEach(asyncFn));

  await collectGarbage();

  expect(captured.deref()).toBeUndefined();
  expect(registered).toEqual([expect.any(Function), undefined]);
});
