/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Circus, Global} from '@jest/types';
import type Runtime from 'jest-runtime';
import {getState, resetState} from '../state';
import {RETRY_TIMES} from '../types';
import {unhandledRejectionHandler} from '../unhandledRejectionHandler';
import {makeDescribe, makeTest} from '../utils';

const makeHook = (
  parent: Circus.DescribeBlock,
  type: Circus.HookType,
): Circus.Hook => ({
  asyncError: new Error(`${type} callsite`),
  fn: () => {},
  parent,
  seenDone: false,
  timeout: undefined,
  type,
});

test('adds owned unhandled rejections without vetoing describe retries', async () => {
  resetState();
  const state = getState();
  const describeBlock = state.rootDescribeBlock;
  const circusTest = makeTest(
    () => {},
    undefined,
    false,
    'test',
    describeBlock,
    undefined,
    new Error('test callsite'),
    false,
  );
  describeBlock.children.push(circusTest);
  describeBlock.tests.push(circusTest);

  const runtime = {
    enterTestCode: jest.fn(),
    leaveTestCode: jest.fn(),
  } as unknown as Runtime;
  const handler = unhandledRejectionHandler(runtime, false);

  const beforeAllHook = makeHook(describeBlock, 'beforeAll');
  state.unhandledRejectionErrorByPromiseByHook.set(beforeAllHook, new Map());
  state.unhandledRejectionErrorByPromiseByHook
    .get(beforeAllHook)!
    .set(Promise.resolve(), new Error('beforeAll rejection'));
  await handler(
    {
      describeBlock,
      hook: beforeAllHook,
      name: 'hook_success',
    },
    state,
  );

  const afterAllHook = makeHook(describeBlock, 'afterAll');
  state.unhandledRejectionErrorByPromiseByHook.set(afterAllHook, new Map());
  state.unhandledRejectionErrorByPromiseByHook
    .get(afterAllHook)!
    .set(Promise.resolve(), new Error('afterAll rejection'));
  await handler(
    {
      describeBlock,
      hook: afterAllHook,
      name: 'hook_success',
    },
    state,
  );
  circusTest.unhandledRejectionErrorByPromise.set(
    Promise.resolve(),
    new Error('beforeEach rejection'),
  );
  await handler(
    {
      hook: makeHook(describeBlock, 'beforeEach'),
      name: 'hook_success',
      test: circusTest,
    },
    state,
  );
  circusTest.unhandledRejectionErrorByPromise.clear();

  circusTest.unhandledRejectionErrorByPromise.set(
    Promise.resolve(),
    new Error('test rejection'),
  );
  await handler({name: 'test_fn_success', test: circusTest}, state);

  expect(state.processErrorGeneration).toBe(0);
  expect(circusTest.errors).toHaveLength(3);
  expect(state.unhandledErrors).toHaveLength(1);
  expect(runtime.leaveTestCode).toHaveBeenCalledTimes(4);
});

test('drains global unhandled rejections before the run result is created', async () => {
  resetState();
  const state = getState();
  const runtime = {
    enterTestCode: jest.fn(),
    leaveTestCode: jest.fn(),
  } as unknown as Runtime;
  const handler = unhandledRejectionHandler(runtime, false);
  const promise = Promise.resolve();
  const error = new Error('global rejection');

  state.unhandledRejectionErrorByPromise.set(promise, error);
  state.unhandledRejectionErrorByPromiseTarget.set(
    promise,
    state.unhandledRejectionErrorByPromise,
  );

  await handler({name: 'run_finish'}, state);

  expect(state.unhandledErrors).toHaveLength(1);
  expect(state.unhandledErrors[0].cause).toBe(error);
  expect(state.unhandledRejectionErrorByPromise.size).toBe(0);
  expect(state.unhandledRejectionErrorByPromiseTarget.has(promise)).toBe(false);
});

test('does not enter test code on test_fn_start when test already has hook errors', async () => {
  resetState();
  const state = getState();
  const describeBlock = state.rootDescribeBlock;
  const circusTest = makeTest(
    () => {},
    undefined,
    false,
    'test',
    describeBlock,
    undefined,
    new Error('test callsite'),
    false,
  );
  circusTest.errors.push(new Error('beforeEach failed'));

  const runtime = {
    enterTestCode: jest.fn(),
    leaveTestCode: jest.fn(),
  } as unknown as Runtime;
  const handler = unhandledRejectionHandler(runtime, false);

  await handler({name: 'test_fn_start', test: circusTest}, state);

  expect(runtime.enterTestCode).not.toHaveBeenCalled();
});

const makeFailedTest = (parent: Circus.DescribeBlock) => {
  const circusTest = makeTest(
    () => {},
    undefined,
    false,
    'test',
    parent,
    undefined,
    new Error('test callsite'),
    false,
  );
  parent.children.push(circusTest);
  parent.tests.push(circusTest);
  const failure = new Error('assertion failed');
  circusTest.errors.push(failure);

  // Simulate Node reporting a rejection on the next turn without creating
  // a real unhandled rejection in the test runner.
  const reason = new Error('task failed');
  setImmediate(() => {
    circusTest.unhandledRejectionErrorByPromise.set(Promise.resolve(), reason);
  });
  return {circusTest, failure, reason};
};

test('does not delay a passing file to check for rejections', async () => {
  resetState();
  const state = getState();
  const handler = unhandledRejectionHandler({} as Runtime, false);
  const nextTurn = jest.fn();
  const immediate = setImmediate(nextTurn);
  try {
    await handler(
      {describeBlock: state.rootDescribeBlock, name: 'run_describe_finish'},
      state,
    );
    expect(nextTurn).not.toHaveBeenCalled();
  } finally {
    clearImmediate(immediate);
  }
});

test.each(['file', 'describe retry'])(
  'collects a late rejection after cleanup at the end of a %s',
  async boundary => {
    resetState();
    const state = getState();
    const describeBlock =
      boundary === 'file'
        ? state.rootDescribeBlock
        : makeDescribe('nested', state.rootDescribeBlock);
    if (boundary === 'describe retry') {
      state.describeRetryOptions.set(describeBlock, {numRetries: 1});
    }
    const handler = unhandledRejectionHandler({} as Runtime, false);
    const {circusTest, failure, reason} = makeFailedTest(describeBlock);

    await handler({name: 'test_done', test: circusTest}, state);
    expect(circusTest.errors).toEqual([failure]);
    await handler({describeBlock, name: 'run_describe_finish'}, state);

    expect(circusTest.errors).toMatchObject([
      failure,
      [{cause: reason}, circusTest.asyncError],
    ]);
  },
);

test('collects a late rejection before a test retry reuses the entry', async () => {
  resetState();
  const state = getState();
  const handler = unhandledRejectionHandler({} as Runtime, false);
  const {circusTest, failure, reason} = makeFailedTest(state.rootDescribeBlock);
  const globals = globalThis as Global.Global;
  const previous = globals[RETRY_TIMES];
  globals[RETRY_TIMES] = '1';
  try {
    await handler({name: 'test_done', test: circusTest}, state);
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globals, RETRY_TIMES);
    } else {
      globals[RETRY_TIMES] = previous;
    }
  }

  expect(circusTest.errors).toMatchObject([
    failure,
    [{cause: reason}, circusTest.asyncError],
  ]);
  expect(circusTest.unhandledRejectionErrorByPromise.size).toBe(0);
});
