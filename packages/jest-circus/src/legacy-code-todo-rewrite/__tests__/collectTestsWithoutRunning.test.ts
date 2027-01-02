/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {beforeEach, describe, expect, it, jest} from '@jest/globals';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import type {Circus} from '@jest/types';
import {describe as circusDescribe, test as circusTest} from '../../index';
import {getState as getRunnerState, resetState} from '../../state';
import {makeDescribe, makeTest} from '../../utils';
import {collectTestsWithoutRunning} from '../jestAdapterInit';

jest.mock('../../state', () => {
  const actual =
    jest.requireActual<typeof import('../../state')>('../../state');
  return {...actual, dispatch: jest.fn<typeof actual.dispatch>()};
});

beforeEach(() => {
  resetState();
});

const addTest = (
  name: string,
  parent: Circus.DescribeBlock,
  mode: Circus.TestMode = undefined,
  failing = false,
) => {
  const test = makeTest(
    () => {},
    mode,
    false,
    name,
    parent,
    undefined,
    new Error(),
    failing,
  );
  parent.children.push(test);
};

const collect = (testPath = '/test.js') =>
  collectTestsWithoutRunning({
    config: makeProjectConfig(),
    globalConfig: makeGlobalConfig(),
    testPath,
  });

describe('collectTestsWithoutRunning', () => {
  it('resolves status and counts per test mode to match a real run', async () => {
    const root = getRunnerState().rootDescribeBlock;
    addTest('runnable', root);
    addTest('skipped', root, 'skip');
    addTest('todo', root, 'todo');

    const result = await collect();

    expect(
      result.testResults.map(r => ({status: r.status, title: r.title})),
    ).toEqual([
      {status: 'passed', title: 'runnable'},
      {status: 'pending', title: 'skipped'},
      {status: 'todo', title: 'todo'},
    ]);
    expect(result.testResults[0].wouldRun).toBe(true);
    expect(result.numPassingTests).toBe(1);
    expect(result.numPendingTests).toBe(1);
    expect(result.numTodoTests).toBe(1);
  });

  it('marks tests under a skipped describe as pending', async () => {
    const root = getRunnerState().rootDescribeBlock;
    const skipped = makeDescribe('skipped suite', root, 'skip');
    root.children.push(skipped);
    addTest('child', skipped);

    const result = await collect();

    expect(result.testResults[0].status).toBe('pending');
    expect(result.numPendingTests).toBe(1);
  });

  it('collects focused tests and suites inside a skipped describe', async () => {
    circusDescribe.skip('skipped', () => {
      circusTest('still skipped', () => {});
      circusTest.only('direct', () => {});
      circusDescribe.only('focused', () => {
        circusTest('selected', () => {});
        circusTest.todo('future');
      });
    });

    const result = await collect();

    expect(result.testResults).toMatchObject([
      {status: 'pending', title: 'still skipped'},
      {status: 'passed', title: 'direct', wouldRun: true},
      {status: 'passed', title: 'selected', wouldRun: true},
      {status: 'todo', title: 'future'},
    ]);
  });

  it('focuses the file when a test overrides an inherited skip', async () => {
    circusDescribe.skip('skipped', () => {
      circusDescribe('nested', () => {
        circusTest.only('focused', () => {});
        circusTest.todo('later');
      });
    });
    circusTest('unfocused', () => {});

    const result = await collect();

    expect(result.testResults).toMatchObject([
      {status: 'passed', title: 'focused', wouldRun: true},
      {status: 'pending', title: 'later'},
      {status: 'pending', title: 'unfocused'},
    ]);
  });

  it('marks unfocused tests as pending when the file has focused tests', async () => {
    const state = getRunnerState();
    state.hasFocusedTests = true;
    addTest('focused', state.rootDescribeBlock, 'only');
    addTest('unfocused', state.rootDescribeBlock);
    addTest('todo survives focus', state.rootDescribeBlock, 'todo');

    const result = await collect();

    expect(
      result.testResults.map(r => ({status: r.status, title: r.title})),
    ).toEqual([
      {status: 'passed', title: 'focused'},
      {status: 'pending', title: 'unfocused'},
      {status: 'todo', title: 'todo survives focus'},
    ]);
  });

  it('preserves the failing flag for xfail tests', async () => {
    const root = getRunnerState().rootDescribeBlock;
    addTest('xfail', root, undefined, true);

    const result = await collect();

    expect(result.testResults[0].failing).toBe(true);
    expect(result.testResults[0].status).toBe('passed');
  });

  it('collects nested tests with correct ancestor titles', async () => {
    const root = getRunnerState().rootDescribeBlock;
    const outer = makeDescribe('outer', root);
    root.children.push(outer);
    const inner = makeDescribe('inner', outer);
    outer.children.push(inner);
    addTest('deep test', inner);

    const result = await collect();

    expect(result.testResults[0].ancestorTitles).toEqual(['outer', 'inner']);
    expect(result.testResults[0].fullName).toBe('outer inner deep test');
  });

  it('preserves source order across describe blocks', async () => {
    const root = getRunnerState().rootDescribeBlock;
    const a = makeDescribe('A', root);
    root.children.push(a);
    addTest('first', a);
    const b = makeDescribe('B', root);
    root.children.push(b);
    addTest('second', b);

    const result = await collect();

    expect(result.testResults.map(r => r.title)).toEqual(['first', 'second']);
  });

  it('returns empty results when no tests exist', async () => {
    const result = await collect();
    expect(result.testResults).toHaveLength(0);
  });

  it('reports unhandled errors along with the collected tests', async () => {
    const state = getRunnerState();
    addTest('a test', state.rootDescribeBlock);
    state.unhandledErrors.push(new Error('first'), new Error('second'));

    const result = await collect();

    expect(result.numPassingTests).toBe(1);
    expect(result.testExecError?.message).toBe('first');
    expect(result.testExecError?.stack).toContain('first');
    expect(result.failureMessage).toContain('first');
    expect(result.failureMessage).toContain('second');
  });

  it('reports testNamePattern-deselected tests as pending, like a real run', async () => {
    const state = getRunnerState();
    state.testNamePattern = /one/;
    addTest('test one', state.rootDescribeBlock);
    addTest('test two', state.rootDescribeBlock);
    addTest('todo one', state.rootDescribeBlock, 'todo');
    addTest('todo two', state.rootDescribeBlock, 'todo');

    const result = await collect();

    expect(
      result.testResults.map(r => ({status: r.status, title: r.title})),
    ).toEqual([
      {status: 'passed', title: 'test one'},
      {status: 'pending', title: 'test two'},
      {status: 'todo', title: 'todo one'},
      {status: 'pending', title: 'todo two'},
    ]);
    expect(result.numPassingTests).toBe(1);
    expect(result.numPendingTests).toBe(2);
    expect(result.numTodoTests).toBe(1);
  });
});
