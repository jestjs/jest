/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type Runtime from 'jest-runtime';
// Under Jasmine, importing eventHandler first registers it as undefined
// because utils imports state, which imports eventHandler.
import {
  addEventHandler,
  beforeAll as circusBeforeAll,
  describe as circusDescribe,
  test as circusTest,
  removeEventHandler,
} from '../index';
import eventHandler from '../eventHandler';
import {dispatch, getState, resetState} from '../state';
import {
  finishDescribeRetryAttempt,
  runInTestExecutionContext,
  startDescribeRetryAttempt,
} from '../testExecutionContext';
import {unhandledRejectionHandler} from '../unhandledRejectionHandler';
import {makeTest} from '../utils';

test('addEventHandler and removeEventHandler control handlers', async () => {
  const spy: any = jest.fn();

  addEventHandler(spy);
  expect(spy).not.toHaveBeenCalledWith({name: 'unknown1'}, expect.anything());
  await dispatch({name: 'unknown1' as any});
  expect(spy).toHaveBeenCalledWith({name: 'unknown1'}, expect.anything());

  removeEventHandler(spy);
  expect(spy).not.toHaveBeenCalledWith({name: 'unknown2'}, expect.anything());
  await dispatch({name: 'unknown2' as any});
  expect(spy).not.toHaveBeenCalledWith({name: 'unknown2'}, expect.anything());
});

test('clears the currently running test when a test is skipped or todo', async () => {
  resetState();
  const state = getState();
  const circusTest = makeTest(
    () => {},
    undefined,
    false,
    'test',
    state.rootDescribeBlock,
    undefined,
    new Error(),
    false,
  );

  state.currentlyRunningTest = circusTest;
  await eventHandler({name: 'test_skip', test: circusTest}, state);
  expect(circusTest.status).toBe('skip');
  expect(state.currentlyRunningTest).toBeNull();

  state.currentlyRunningTest = circusTest;
  await eventHandler({name: 'test_todo', test: circusTest}, state);
  expect(circusTest.status).toBe('todo');
  expect(state.currentlyRunningTest).toBeNull();
});

test('uses the event state for both thrown errors and late beforeAll rejections', async () => {
  resetState();
  circusBeforeAll(() => {});
  circusTest('selected', () => {});
  circusDescribe('nested', () => {
    circusTest('filtered', () => {});
  });
  const state = {...getState(), testNamePattern: /selected/};
  const describeBlock = state.rootDescribeBlock;
  const hook = describeBlock.hooks[0];
  const error = new Error('setup failed');
  const reason = new Error('late rejection');

  await eventHandler({describeBlock, error, hook, name: 'hook_failure'}, state);
  state.unhandledRejectionErrorByPromiseByHook.set(
    hook,
    new Map([[Promise.resolve(), reason]]),
  );
  const handler = unhandledRejectionHandler({} as Runtime, false);
  await handler({describeBlock, name: 'run_describe_finish'}, state);

  expect(describeBlock.children).toMatchObject([
    {
      errors: [
        [error, hook.asyncError],
        [{cause: reason}, hook.asyncError],
      ],
    },
    {tests: [{errors: []}]},
  ]);
});

test('uses the async owner for process errors and handled rejections', async () => {
  resetState();
  const state = getState();
  const circusTest = makeTest(
    () => {},
    undefined,
    false,
    'test',
    state.rootDescribeBlock,
    undefined,
    new Error(),
    false,
  );
  const testError = new Error('test error');

  await runInTestExecutionContext({test: circusTest}, () =>
    eventHandler({error: testError, name: 'error'}, state),
  );
  expect(state.processErrorGeneration).toBe(0);
  expect(circusTest.errors).toContain(testError);

  const rejection = Promise.resolve();
  const rejectionError = new Error('rejection');
  await runInTestExecutionContext({test: circusTest}, () =>
    eventHandler(
      {error: rejectionError, name: 'error', promise: rejection},
      state,
    ),
  );
  expect(circusTest.unhandledRejectionErrorByPromise.get(rejection)).toBe(
    rejectionError,
  );

  await eventHandler({name: 'error_handled', promise: rejection}, state);
  expect(circusTest.unhandledRejectionErrorByPromise.has(rejection)).toBe(
    false,
  );

  const processError = new Error('process error');
  await eventHandler({error: processError, name: 'error'}, state);
  expect(state.unhandledErrors).toContain(processError);
});

test('only vetoes unowned rejections during a describe attempt', async () => {
  resetState();
  const state = getState();
  const circusTest = makeTest(
    () => {},
    undefined,
    false,
    'test',
    state.rootDescribeBlock,
    undefined,
    new Error(),
    false,
  );
  startDescribeRetryAttempt();

  try {
    const ownedRejection = Promise.resolve();
    await runInTestExecutionContext({test: circusTest}, () =>
      eventHandler(
        {
          error: new Error('owned rejection'),
          name: 'error',
          promise: ownedRejection,
        },
        state,
      ),
    );
    expect(state.processErrorGeneration).toBe(0);
    expect(
      circusTest.unhandledRejectionErrorByPromise.has(ownedRejection),
    ).toBe(true);

    await runInTestExecutionContext({test: circusTest}, () =>
      eventHandler({error: new Error('owned exception'), name: 'error'}, state),
    );
    expect(state.processErrorGeneration).toBe(0);

    const outsideRejection = Promise.resolve();
    await eventHandler(
      {
        error: new Error('outside rejection'),
        name: 'error',
        promise: outsideRejection,
      },
      state,
    );
    expect(state.processErrorGeneration).toBe(1);
    expect(state.unhandledRejectionErrorByPromise.has(outsideRejection)).toBe(
      true,
    );
  } finally {
    finishDescribeRetryAttempt();
  }
});
