/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {onNodeVersions} from '@jest/test-utils';
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'jest-package-without-manifest');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

const run = (type: string, load: string) => {
  writeFiles(DIR, {
    'a.test.cjs': `
      test('loads', async () => {
        expect((${load}).value).toBe(17);
      });
    `,
    'node_modules/cjs-package/index.js': 'module.exports = {value: 17};',
    'node_modules/esm-package/index.js': 'export const value = 17;',
    'package.json': JSON.stringify({
      jest: {
        testEnvironment: 'node',
        testMatch: ['**/*.test.cjs'],
        transform: {},
      },
      type,
    }),
  });

  return runJest(DIR, [], {
    nodeOptions: '--experimental-vm-modules --no-warnings',
  });
};

describe.each(['module', 'commonjs'])('in a project with type %s', type => {
  test.each([
    "require('cjs-package')",
    "(await import('cjs-package')).default",
    "await import('esm-package')",
  ])('%s works', load => {
    const {exitCode, stderr} = run(type, load);

    expect(stderr).toContain('1 passed');
    expect(exitCode).toBe(0);
  });

  onNodeVersions('>=24.9.0', () => {
    test('require of an ES module works', () => {
      const {exitCode, stderr} = run(type, "require('esm-package')");

      expect(stderr).toContain('1 passed');
      expect(exitCode).toBe(0);
    });
  });

  onNodeVersions('<24.9.0', () => {
    test('require of an ES module says to import it', () => {
      const {exitCode, stderr} = run(type, "require('esm-package')");

      expect(stderr).toContain('Must use import to load ES Module');
      expect(exitCode).toBe(1);
    });
  });
});
