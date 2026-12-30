/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {expect} from 'tstyche';
import type {MockResolver} from 'jest-util';

// MockResolver

const mockResolver: MockResolver = {
  modulePathForConsistencyCheck: 'module/path/example',

  resolveMockPath: modulePath => {
    expect(modulePath).type.toBe<string>();
    return 'mock/path';
  },

  resolveModulePath: mockPath => {
    expect(mockPath).type.toBe<string>();
    return 'module/path';
  },
};

expect<MockResolver>().type.toBeAssignableFrom(mockResolver);

expect<MockResolver>().type.toBeAssignableFrom({
  modulePathForConsistencyCheck: 'module/path/example',
  resolveMockPath: () => null,
  resolveModulePath: () => null,
});

// resolveMockPath

expect<MockResolver>().type.not.toBeAssignableFrom({
  modulePathForConsistencyCheck: 'module/path/example',
  resolveMockPath: (modulePath: boolean) => 'mock/path',
  resolveModulePath: () => 'module/path',
});

expect<MockResolver>().type.not.toBeAssignableFrom({
  modulePathForConsistencyCheck: 'module/path/example',
  resolveMockPath: () => true,
  resolveModulePath: () => 'module/path',
});

expect<MockResolver>().type.not.toBeAssignableFrom({
  modulePathForConsistencyCheck: 'module/path/example',
  resolveModulePath: () => 'module/path',
});

// resolveModulePath

expect<MockResolver>().type.not.toBeAssignableFrom({
  modulePathForConsistencyCheck: 'module/path/example',
  resolveMockPath: () => 'mock/path',
  resolveModulePath: (mockPath: boolean) => 'module/path',
});

expect<MockResolver>().type.not.toBeAssignableFrom({
  modulePathForConsistencyCheck: 'module/path/example',
  resolveMockPath: () => 'mock/path',
  resolveModulePath: () => true,
});

expect<MockResolver>().type.not.toBeAssignableFrom({
  modulePathForConsistencyCheck: 'module/path/example',
  resolveMockPath: () => 'mock/path',
});

// modulePathForConsistencyCheck

expect<MockResolver>().type.not.toBeAssignableFrom({
  modulePathForConsistencyCheck: true,
  resolveMockPath: () => 'mock/path',
  resolveModulePath: () => 'module/path',
});

expect<MockResolver>().type.not.toBeAssignableFrom({
  resolveMockPath: () => 'mock/path',
  resolveModulePath: () => 'module/path',
});
