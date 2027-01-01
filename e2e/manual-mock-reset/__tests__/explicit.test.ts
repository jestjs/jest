/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('../manualWidget');
jest.mock('../manualCallable');
jest.mock('../manualDeep');
jest.mock(
  'manual-reset-factory',
  () => ({fn: jest.fn(() => 'factory-original')}),
  {virtual: true},
);

beforeEach(() => {
  jest.resetModules();
});

test('resetAllMocks restores manual mocks but not ordinary mocks or spies', () => {
  const {Greeter, bar, foo} = require('../manualWidget');
  const greeter = new Greeter();
  const regular = jest.fn(() => 'regular-original');
  const target = {greet: () => 'real-greet'};
  const spy = jest.spyOn(target, 'greet');
  const {fn: factory} = require('manual-reset-factory');

  expect(foo()).toBe('original');
  expect(bar()).toBe('bar-original');
  expect(greeter.greet()).toBe('proto-original');

  foo.mockReturnValue('override');
  bar.mockReturnValue('bar-override');
  greeter.greet.mockReturnValue('greet-override');
  regular.mockReturnValue('regular-override');
  spy.mockReturnValue('spy-override');
  factory.mockReturnValue('factory-override');
  expect(foo()).toBe('override');
  expect(bar()).toBe('bar-override');
  expect(greeter.greet()).toBe('greet-override');

  jest.resetAllMocks();

  expect(foo).not.toHaveBeenCalled();
  expect(bar).not.toHaveBeenCalled();
  expect(greeter.greet).not.toHaveBeenCalled();
  expect(foo()).toBe('original');
  expect(bar()).toBe('bar-original');
  expect(greeter.greet()).toBe('proto-original');
  expect(regular()).toBeUndefined();
  expect(target.greet()).toBeUndefined();
  expect(factory()).toBeUndefined();
  spy.mockRestore();
  expect(target.greet()).toBe('real-greet');
});

test.each(['mockReset', 'mockRestore'])(
  '%s clears a manual mock now but not its saved implementation',
  operation => {
    const {foo} = require('../manualWidget');

    expect(foo()).toBe('original');
    foo[operation]();
    expect(foo()).toBeUndefined();

    jest.resetAllMocks();

    expect(foo()).toBe('original');
  },
);

test('restores declared branches, not branches or once values added by the test', () => {
  const {branch, declaredBranch} = require('../manualWidget');

  expect(branch('declared')).toBe('declared-original');
  expect(branch('other')).toBe('default');
  branch.mockReturnValue('default-override');
  declaredBranch.mockReturnValue('declared-override');
  branch.whenCalledWith('temporary').mockReturnValue('temporary');
  branch.mockReturnValueOnce('once');
  expect(branch('other')).toBe('once');
  branch.mockReturnValueOnce('unconsumed');
  expect(branch).toHaveBeenCalled();

  jest.resetAllMocks();

  expect(branch).not.toHaveBeenCalled();
  expect(branch('declared')).toBe('declared-original');
  expect(branch('other')).toBe('default');
  expect(branch('temporary')).toBe('default');
});

test('restores an implicitly selected node-module manual mock', () => {
  const {manualMarker} = require('manual-reset-implicit');
  const actual = jest.requireActual('manual-reset-implicit');

  expect(actual.manualMarker()).toBe('real-original');

  expect(manualMarker()).toBe('implicit-original');
  manualMarker.mockReturnValue('override');
  expect(manualMarker()).toBe('override');

  jest.resetAllMocks();

  expect(manualMarker()).toBe('implicit-original');
});

test('restores mocks on a function export and behind getters without reading getters on load', () => {
  const callable = require('../manualCallable');

  expect(callable.getGetterReads()).toBe(0);
  const named = callable.named;
  expect(callable.getGetterReads()).toBe(1);
  expect(callable()).toBe('root-original');
  expect(callable.get()).toBe('get-original');
  expect(named()).toBe('named-original');
  callable.mockReturnValue('override');
  callable.get.mockReturnValue('get-override');
  named.mockReturnValue('named-override');

  jest.resetAllMocks();

  expect(callable.getGetterReads()).toBe(1);
  expect(callable()).toBe('root-original');
  expect(callable.get()).toBe('get-original');
  expect(named()).toBe('named-original');
});

test('does not traverse deep real exports or mark mocks from the real module', () => {
  const {own, realGraph} = require('../manualDeep');

  expect(own()).toBe('manual-original');
  expect(realGraph.ordinary()).toBe('real-module-original');
  own.mockReturnValue('override');
  realGraph.ordinary.mockReturnValue('ordinary-override');

  jest.resetAllMocks();

  expect(own()).toBe('manual-original');
  expect(realGraph.ordinary()).toBeUndefined();
});
