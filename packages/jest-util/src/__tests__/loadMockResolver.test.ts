/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import loadMockResolver from '../loadMockResolver';

const fixture = (name: string) =>
  path.join(__dirname, '__fixtures__', `${name}.js`);

describe('loadMockResolver', () => {
  it('resolves between modules and mocks', () => {
    const resolver = loadMockResolver(fixture('mockResolver'));

    expect(resolver.resolveMockPath('/app/src/a.js')).toBe('/app/mocks/a.js');
    expect(resolver.resolveModulePath('/app/mocks/a.js')).toBe('/app/src/a.js');
    expect(resolver.resolveModulePath('/app/src/a.js')).toBeNull();
  });

  it('does not let a module be its own mock', () => {
    const resolver = loadMockResolver(fixture('mockResolver'));

    expect(resolver.resolveMockPath('/app/lib/a.js')).toBeNull();
  });

  it('throws if a function is missing', () => {
    expect(() =>
      loadMockResolver(fixture('mockResolver-missing-resolveModulePath')),
    ).toThrow(
      'Custom mock resolver must implement a `resolveModulePath` as a function.',
    );
  });

  it('throws if the functions are inconsistent', () => {
    expect(() =>
      loadMockResolver(fixture('mockResolver-inconsistent-fns')),
    ).toThrow(
      "Custom mock resolver functions must transform paths consistently, i.e. expects resolveModulePath(resolveMockPath('/app/src/example.js')) === null",
    );
  });
});
