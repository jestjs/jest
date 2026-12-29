/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {MockResolver} from 'jest-util';

const MOCKS_DIRECTORY = '__mocks__';
const MOCKS_PATTERN = `${path.sep}${MOCKS_DIRECTORY}${path.sep}`;

// `jest-runtime` finds `dir/__mocks__/Module.js` from `dir/Module.js`. A mock
// nested deeper in `__mocks__` is only reachable by its mock name.
export const getAdjacentModulePath = (filePath: string): string | null => {
  const mockDirectory = path.dirname(filePath);
  return path.basename(mockDirectory) === MOCKS_DIRECTORY
    ? path.join(path.dirname(mockDirectory), path.basename(filePath))
    : null;
};

const getMockName = (filePath: string): string => {
  const mockPath = filePath.split(MOCKS_PATTERN)[1];
  return mockPath
    .slice(0, mockPath.lastIndexOf(path.extname(mockPath)))
    .replaceAll('\\', '/');
};

// Returns `null` for a file that is not found by name. `jest-runtime` finds the
// mock of a path by asking the mock resolver.
export const resolveMockName = (
  filePath: string,
  options: {mockResolver?: MockResolver; mocksPattern: RegExp | null},
): string | null => {
  if (options.mockResolver) {
    const mockedModule = options.mockResolver.resolveModulePath(filePath);
    return mockedModule === null || path.isAbsolute(mockedModule)
      ? null
      : mockedModule.replaceAll('\\', '/');
  }
  return options.mocksPattern?.test(filePath) ? getMockName(filePath) : null;
};

export default getMockName;
