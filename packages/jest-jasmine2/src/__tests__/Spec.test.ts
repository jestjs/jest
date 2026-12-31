/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {setFlagsFromString} from 'node:v8';
import {runInNewContext} from 'node:vm';
import Spec, {type Attributes} from '../jasmine/Spec';
import queueRunner, {type QueueableFn} from '../queueRunner';

const createAttributes = () =>
  ({
    description: 'spec',
    getTestPath: () => 'test.js',
    id: 'spec0',
    queueableFn: {fn() {}},
  }) as unknown as Attributes;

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

function createSpecFromClosure() {
  const captured = {};
  const createSpec = (attributes: Attributes) => {
    void captured;
    return new Spec(attributes);
  };

  return {
    captured: new WeakRef(captured),
    spec: createSpec(createAttributes()),
  };
}

it('does not retain the closures that created it', async () => {
  const {captured, spec} = createSpecFromClosure();

  await collectGarbage();

  expect(captured.deref()).toBeUndefined();
  expect(spec.initError.stack).toContain('createSpec');
});

it.each([
  ['skips the test', false, ['beforeEach', 'afterEach']],
  // Its body has already started, so it still has to finish.
  ['waits for a concurrent test', true, ['beforeEach', 'test', 'afterEach']],
])('%s after a failing `beforeEach`', async (_, concurrent, expectedCalls) => {
  const calls: Array<string> = [];
  const logCall = (name: string, error?: Error): QueueableFn => ({
    fn(done) {
      calls.push(name);
      if (error) {
        throw error;
      }
      done();
    },
  });
  const spec = new Spec({
    ...createAttributes(),
    beforeAndAfterFns: () => ({
      afters: [logCall('afterEach')],
      befores: [
        logCall('beforeEach', new Error('fail')),
        logCall('later beforeEach'),
      ],
    }),
    queueRunnerFactory: queueRunner,
    queueableFn: logCall('test'),
  });
  spec.concurrent = concurrent;

  await new Promise<void>(resolve => spec.execute(resolve));

  expect(calls).toEqual(expectedCalls);
  expect(spec.result.failedExpectations).toHaveLength(1);
});
