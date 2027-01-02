/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Circus, Global} from '@jest/types';
import {protectProperties, setGlobal} from 'jest-util';
import eventHandler from './eventHandler';
import formatNodeAssertErrors from './formatNodeAssertErrors';
import {EVENT_HANDLERS, STATE_SYM} from './types';
import {makeDescribe} from './utils';

const handlers: Array<Circus.EventHandler> = ((globalThis as Global.Global)[
  EVENT_HANDLERS
] as Array<Circus.EventHandler>) || [eventHandler, formatNodeAssertErrors];
setGlobal(globalThis, EVENT_HANDLERS, handlers, 'retain');

export const ROOT_DESCRIBE_BLOCK_NAME = 'ROOT_DESCRIBE_BLOCK';

const createState = (): Circus.State => {
  const ROOT_DESCRIBE_BLOCK = makeDescribe(ROOT_DESCRIBE_BLOCK_NAME);
  return {
    currentDescribeBlock: ROOT_DESCRIBE_BLOCK,
    currentlyRunningTest: null,
    describeRetryOptions: new WeakMap(),
    expand: undefined,
    hasFocusedTests: false,
    hasStarted: false,
    includeTestLocationInResult: false,
    maxConcurrency: 5,
    parentProcess: null,
    processErrorGeneration: 0,
    rootDescribeBlock: ROOT_DESCRIBE_BLOCK,
    seed: 0,
    testNamePattern: null,
    testRetryOptions: new WeakMap(),
    testTimeout: 5000,
    unhandledErrors: [],
    unhandledRejectionErrorByPromise: new Map(),
    unhandledRejectionErrorByPromiseByHook: new WeakMap(),
    unhandledRejectionErrorByPromiseTarget: new WeakMap(),
  };
};

const initializeState = (state: Circus.State): Circus.State => {
  state.describeRetryOptions ??= new WeakMap();
  state.processErrorGeneration ??= 0;
  state.testRetryOptions ??= new WeakMap();
  state.unhandledRejectionErrorByPromiseByHook ??= new WeakMap();
  state.unhandledRejectionErrorByPromiseTarget ??= new WeakMap();
  return state;
};

// This is read for every event, and globals are slow to read if the global object
// is contextified. The global is there for the environment's globals cleanup.
let currentState: Circus.State;

export const getState = (): Circus.State => currentState;
export const setState = (state: Circus.State): Circus.State => {
  const initializedState = initializeState(state);
  currentState = initializedState;
  setGlobal(globalThis, STATE_SYM, initializedState);
  protectProperties(initializedState, [
    'describeRetryOptions',
    'hasFocusedTests',
    'hasStarted',
    'includeTestLocationInResult',
    'maxConcurrency',
    'processErrorGeneration',
    'seed',
    'testNamePattern',
    'testRetryOptions',
    'testTimeout',
    'unhandledErrors',
    'unhandledRejectionErrorByPromise',
    'unhandledRejectionErrorByPromiseByHook',
    'unhandledRejectionErrorByPromiseTarget',
  ]);
  return initializedState;
};
export const resetState = (): void => {
  setState(createState());
};

resetState();

export const dispatch = async (event: Circus.AsyncEvent): Promise<void> => {
  for (const handler of handlers) {
    await handler(event, getState());
  }
};

export const dispatchSync = (event: Circus.SyncEvent): void => {
  for (const handler of handlers) {
    handler(event, getState());
  }
};

export const addEventHandler = (handler: Circus.EventHandler): void => {
  handlers.push(handler);
};

export const removeEventHandler = (handler: Circus.EventHandler): void => {
  const index = handlers.lastIndexOf(handler);
  if (index !== -1) {
    handlers.splice(index, 1);
  }
};
