/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Circus, Global} from '@jest/types';
import type Runtime from 'jest-runtime';
import {describe as circusDescribe, test as circusTest} from '../index';
import eventHandler from '../eventHandler';
import run from '../run';
import {getState, resetState} from '../state';
import {runInTestExecutionContext} from '../testExecutionContext';
import {LOG_ERRORS_BEFORE_RETRY} from '../types';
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

const addTest = (parent: Circus.DescribeBlock) => {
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
  return circusTest;
};

test('uses the original Node timer even when a test mocks timers/promises', async () => {
  resetState();
  const state = getState();
  const handler = unhandledRejectionHandler({} as Runtime, false);
  const timers = jest.requireActual<typeof import('node:timers/promises')>(
    'node:timers/promises',
  );
  const mock = jest
    .spyOn(timers, 'setTimeout')
    .mockRejectedValue(new Error('mocked timer'));
  try {
    await handler({name: 'run_finish'}, state);
    expect(mock).not.toHaveBeenCalled();
  } finally {
    mock.mockRestore();
  }
});

test.each(['passing file', 'failing file', 'describe retry'])(
  'collects a late rejection after cleanup for a %s',
  async boundary => {
    resetState();
    const state = getState();
    const describeBlock =
      boundary === 'describe retry'
        ? makeDescribe('nested', state.rootDescribeBlock)
        : state.rootDescribeBlock;
    if (boundary === 'describe retry') {
      state.describeRetryOptions.set(describeBlock, {numRetries: 1});
    }
    const handler = unhandledRejectionHandler({} as Runtime, false);
    const circusTest = addTest(describeBlock);
    const failures =
      boundary === 'failing file' ? [new Error('assertion failed')] : [];
    circusTest.errors.push(...failures);
    const reason = new Error('task failed');
    // Simulate Node reporting a rejection without rejecting a real promise.
    process.nextTick(() => {
      circusTest.unhandledRejectionErrorByPromise.set(
        Promise.resolve(),
        reason,
      );
    });

    await handler({name: 'test_done', test: circusTest}, state);
    expect(circusTest.errors).toEqual(failures);
    if (boundary === 'describe retry') {
      await handler({describeBlock, name: 'run_describe_finish'}, state);
    } else {
      await handler({name: 'run_finish'}, state);
    }

    expect(circusTest.errors).toMatchObject([
      ...failures,
      [{cause: reason}, circusTest.asyncError],
    ]);
  },
);

test.each([false, true])(
  'attributes late rejections to the original attempt with logErrorsBeforeRetry=%s',
  async logErrors => {
    resetState();
    const state = getState();
    const handler = unhandledRejectionHandler({} as Runtime, false);
    const test = addTest(state.rootDescribeBlock);
    const globals = globalThis as Global.Global;
    const previous = globals[LOG_ERRORS_BEFORE_RETRY];
    globals[LOG_ERRORS_BEFORE_RETRY] = logErrors;
    const failure = new Error('assertion failed');
    const reason = new Error('task failed');
    const handled = Promise.resolve();
    const timerError = new Error('left by the first attempt');
    try {
      test.errors.push(failure);
      runInTestExecutionContext({test}, () => {
        process.nextTick(() => {
          eventHandler({error: timerError, name: 'error'}, state);
          eventHandler(
            {error: reason, name: 'error', promise: Promise.resolve()},
            state,
          );
          eventHandler(
            {
              error: new Error('handled in afterAll'),
              name: 'error',
              promise: handled,
            },
            state,
          );
        });
      });
      const retry = {name: 'test_retry', test} as const;
      await eventHandler(retry, state);
      await handler(retry, state);
      await new Promise(resolve => process.nextTick(resolve));
      await eventHandler({name: 'error_handled', promise: handled}, state);
      await handler(
        {describeBlock: state.rootDescribeBlock, name: 'run_describe_finish'},
        state,
      );
      await handler({name: 'run_finish'}, state);
    } finally {
      if (previous === undefined) {
        Reflect.deleteProperty(globals, LOG_ERRORS_BEFORE_RETRY);
      } else {
        globals[LOG_ERRORS_BEFORE_RETRY] = previous;
      }
    }

    expect(test.errors).toEqual([]);
    expect(test.retryReasons).toMatchObject(
      logErrors
        ? [failure, [{cause: reason}, test.asyncError], timerError]
        : [],
    );
    expect(state.unhandledRejectionErrorByPromiseTarget.has(handled)).toBe(
      false,
    );
  },
);

test('keeps where a test is defined for a rejection after its describe', async () => {
  resetState();
  const state = getState();
  let rejectingTest!: Circus.TestEntry;
  circusDescribe('describe', () => {
    circusTest('rejects late', () => {
      rejectingTest = state.currentlyRunningTest!;
    });
  });
  await run();
  expect(rejectingTest.fn).toBeUndefined();

  const runtime = {
    enterTestCode: jest.fn(),
    leaveTestCode: jest.fn(),
  } as unknown as Runtime;
  const handler = unhandledRejectionHandler(runtime, false);
  rejectingTest.unhandledRejectionErrorByPromise.set(
    Promise.resolve(),
    'no stack',
  );
  await handler(
    {describeBlock: state.rootDescribeBlock, name: 'run_describe_finish'},
    state,
  );
  await handler({name: 'run_finish'}, state);

  expect(rejectingTest.errors).toEqual([
    [
      expect.objectContaining({cause: 'no stack'}),
      expect.objectContaining({
        stack: expect.stringContaining('unhandledRejectionHandler.test.ts'),
      }),
    ],
  ]);
});
