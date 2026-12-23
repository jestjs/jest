/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {setFlagsFromString} from 'node:v8';
import {runInNewContext} from 'node:vm';
import Spec, {type Attributes} from '../jasmine/Spec';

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
