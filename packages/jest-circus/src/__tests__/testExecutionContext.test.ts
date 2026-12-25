/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {AsyncResource} from 'node:async_hooks';
import type {Circus} from '@jest/types';
import {
  disableTestExecutionContext,
  getTestExecutionContext,
  runInTestExecutionContext,
} from '../testExecutionContext';

const test1 = {name: 'test'} as Circus.TestEntry;
const hook = {type: 'beforeEach'} as Circus.Hook;
const describeBlock = {name: 'describe'} as Circus.DescribeBlock;

test('nested contexts inherit from the outer one', () => {
  runInTestExecutionContext({test: test1}, () => {
    runInTestExecutionContext({hook}, () => {
      expect(getTestExecutionContext()).toEqual({hook, test: test1});
    });
    expect(getTestExecutionContext()).toEqual({test: test1});
  });
  expect(getTestExecutionContext()).toBeUndefined();
});

test('a leaked async resource loses its context on teardown', () => {
  let leaked: AsyncResource | undefined;

  runInTestExecutionContext({describeBlock, test: test1}, () => {
    runInTestExecutionContext({hook}, () => {
      leaked = new AsyncResource('LEAKED');
    });
  });
  expect(leaked!.runInAsyncScope(getTestExecutionContext)).toEqual({
    describeBlock,
    hook,
    test: test1,
  });

  disableTestExecutionContext();

  expect(leaked!.runInAsyncScope(getTestExecutionContext)).toBeUndefined();
});
