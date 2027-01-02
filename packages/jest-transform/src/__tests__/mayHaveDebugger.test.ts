/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// `process.features` is read-only.
const originalFeatures = Object.getOwnPropertyDescriptor(process, 'features')!;

const load = ({
  hasInspector = true,
  isMainThread = true,
  url,
}: {
  hasInspector?: boolean;
  isMainThread?: boolean;
  url?: string;
}) => {
  Object.defineProperty(process, 'features', {
    ...originalFeatures,
    value: {...process.features, inspector: hasInspector},
  });
  jest.doMock('node:worker_threads', () => ({isMainThread}));
  jest.doMock('node:inspector', () => {
    if (!hasInspector) {
      throw new Error('Inspector is not available');
    }
    return {url: () => url};
  });
  return (
    require('../mayHaveDebugger') as typeof import('../mayHaveDebugger')
  ).default();
};

beforeEach(() => {
  jest.resetModules();
});

afterEach(() => {
  Object.defineProperty(process, 'features', originalFeatures);
});

test('is true if the inspector is open', () => {
  expect(load({url: 'ws://127.0.0.1:9229/id'})).toBe(true);
});

test('is false if the inspector is not open', () => {
  expect(load({})).toBe(false);
});

test('is false if Node was built without the inspector', () => {
  expect(load({hasInspector: false})).toBe(false);
});

test('is true in a worker thread', () => {
  expect(load({isMainThread: false})).toBe(true);
});
