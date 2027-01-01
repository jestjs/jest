/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

jest.mock('../manualWidget');

describe.each(['mockReset', 'mockRestore'])('%s', operation => {
  const loadManualWidget = () => require('../manualWidget');
  let manual;
  const regular = jest.fn(() => 'regular-original');

  beforeAll(() => {
    jest.resetModules();
    manual = loadManualWidget();

    expect(manual.foo()).toBe('original');
    manual.foo[operation]();
    expect(manual.foo()).toBeUndefined();
    manual.bar.mockReturnValue('override');
    manual.Greeter.prototype.greet.mockReturnValue('greet-override');
  });

  test('automatic reset restores the manual implementations', () => {
    expect(manual.foo()).toBe('original');
    expect(manual.bar()).toBe('bar-original');
    expect(new manual.Greeter().greet()).toBe('proto-original');
    expect(regular()).toBeUndefined();
  });
});
