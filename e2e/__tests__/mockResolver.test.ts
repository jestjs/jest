/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import {onNodeVersions} from '@jest/test-utils';
import {cleanup, writeFiles} from '../Utils';
import {jest as config} from '../mock-resolver/package.json';
import runJest from '../runJest';

describe('Custom mock resolver', () => {
  it.each(['js', 'mjs'])('finds manual mocks using .%s', ext => {
    const {exitCode, stderr, stdout} = runJest('mock-resolver', [
      `--config=${JSON.stringify({
        ...config,
        mockResolver: `<rootDir>/mockResolver.${ext}`,
      })}`,
      '--coverage',
      '--coverageReporters=text',
    ]);

    expect(stderr).toMatch('Tests:       2 passed, 2 total');
    expect(stdout).toMatch('user.js');
    expect(stdout).not.toMatch('mocks');
    expect(exitCode).toBe(0);
  });

  // Older versions of Node do not support manual mocks in ES modules.
  onNodeVersions('>=24.9.0', () => {
    it('finds the manual mock of an imported module', () => {
      const {exitCode, stderr} = runJest(
        'mock-resolver',
        ['--automock', '--testMatch=**/__tests__/*.mjs'],
        {nodeOptions: '--experimental-vm-modules --no-warnings'},
      );

      expect(stderr).toMatch('Tests:       1 passed, 1 total');
      expect(exitCode).toBe(0);
    });
  });

  it('finds the tests related to a mock', () => {
    const {stdout} = runJest('mock-resolver', [
      '--listTests',
      '--findRelatedTests',
      path.join('tests', 'mocks', 'src', 'user.js'),
    ]);

    expect(stdout).toMatch('mocked.test.js');
  });

  describe('in several projects', () => {
    const DIR = path.resolve(tmpdir(), 'mock-resolver-projects');

    beforeEach(() => cleanup(DIR));
    afterAll(() => cleanup(DIR));

    it('uses the resolver of each project', () => {
      const names = ['first', 'second'];
      writeFiles(DIR, {
        'package.json': JSON.stringify({
          jest: {
            projects: names.map(name => ({
              mockResolver: `<rootDir>/${name}Resolver.js`,
              testEnvironment: 'node',
              testMatch: [`**/${name}.test.js`],
            })),
          },
        }),
        'user.js': "module.exports = 'real';",
      });
      for (const name of names) {
        writeFiles(DIR, {
          [`${name}.test.js`]: `
            jest.mock('./user');
            test('${name}', () => {
              expect(require('./user')).toBe('${name}');
            });
          `,
          [`${name}Resolver.js`]: `
            module.exports = {
              modulePathForConsistencyCheck: 'example.js',
              resolveMockPath: file => file.replace('.js', '.${name}.js'),
              resolveModulePath: file => file.replace('.${name}.js', '.js'),
            };
          `,
          [`user.${name}.js`]: `module.exports = '${name}';`,
        });
      }

      const {exitCode, stderr} = runJest(DIR);

      expect(stderr).toMatch('Tests:       2 passed, 2 total');
      expect(exitCode).toBe(0);
    });
  });
});
