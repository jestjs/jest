/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import runJest from '../runJest';

test.each(['jest-circus/runner', 'jest-jasmine2'])(
  'imported globals (%s)',
  testRunner => {
    const result = runJest('imported-globals', [`--testRunner=${testRunner}`]);
    expect(result.exitCode).toBe(0);
  },
);

test.each(['jest-circus/runner', 'jest-jasmine2'])(
  'imported globals work when a setup file imports `@jest/globals` (%s)',
  testRunner => {
    const result = runJest('imported-globals-setup-files', [
      `--testRunner=${testRunner}`,
    ]);
    expect(result.exitCode).toBe(0);
  },
);

test.each(['jest-circus/runner', 'jest-jasmine2'])(
  'imported globals stay the same when a setup file replaces a global (%s)',
  testRunner => {
    const result = runJest('imported-globals-replaced-global', [
      `--testRunner=${testRunner}`,
    ]);
    expect(result.exitCode).toBe(0);
  },
);
