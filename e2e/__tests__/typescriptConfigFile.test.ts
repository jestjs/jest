/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import {cleanup, writeFiles} from '../Utils';
import runJest, {getConfig} from '../runJest';

const DIR = path.resolve(tmpdir(), 'typescript-config-file');

beforeEach(() => cleanup(DIR));
afterEach(() => cleanup(DIR));

test('works with single typescript config that imports something', () => {
  writeFiles(DIR, {
    '__tests__/mytest.alpha.js': "test('alpha', () => expect(1).toBe(1));",
    '__tests__/mytest.common.js': "test('common', () => expect(1).toBe(1));",
    'alpha.config.ts': `
    import commonRegex from './common.ts';
    export default {
      testRegex: [ commonRegex, '__tests__/mytest.alpha.js' ]
    };`,
    'common.ts': "export default '__tests__/mytest.common.js$';",
  });

  const {stdout, stderr, exitCode} = runJest(
    DIR,
    ['--projects', 'alpha.config.ts'],
    {
      skipPkgJsonCheck: true,
    },
  );

  expect(stderr).toContain('PASS __tests__/mytest.alpha.js');
  expect(stderr).toContain('PASS __tests__/mytest.common.js');
  expect(stderr).toContain('Test Suites: 2 passed, 2 total');
  expect(exitCode).toBe(0);
  expect(stdout).toBe('');
});

test('works with multiple typescript configs', () => {
  writeFiles(DIR, {
    '__tests__/mytest.alpha.js': "test('alpha', () => expect(1).toBe(1));",
    '__tests__/mytest.beta.js': "test('beta', () => expect(1).toBe(1));",
    'alpha.config.ts': `
    export default {
      testRegex: '__tests__/mytest.alpha.js'
    };`,
    'beta.config.ts': `
    export default {
      testRegex: '__tests__/mytest.beta.js'
    };`,
  });

  const {stdout, stderr, exitCode} = runJest(
    DIR,
    ['--projects', 'alpha.config.ts', 'beta.config.ts'],
    {
      skipPkgJsonCheck: true,
    },
  );

  expect(stderr).toContain('PASS __tests__/mytest.alpha.js');
  expect(stderr).toContain('PASS __tests__/mytest.beta.js');
  expect(stderr).toContain('Test Suites: 2 passed, 2 total');
  expect(exitCode).toBe(0);
  expect(stdout).toBe('');
});

test('works with multiple typescript configs that import something', () => {
  writeFiles(DIR, {
    '__tests__/mytest.alpha.js': "test('alpha', () => expect(1).toBe(1));",
    '__tests__/mytest.beta.js': "test('beta', () => expect(1).toBe(1));",
    '__tests__/mytest.common.js': "test('common', () => expect(1).toBe(1));",
    'alpha.config.ts': `
    import commonRegex from './common.ts';
    export default {
      testRegex: [ commonRegex, '__tests__/mytest.alpha.js' ]
    };`,
    'beta.config.ts': `
    import commonRegex from './common.ts';
    export default {
      testRegex: [ commonRegex, '__tests__/mytest.beta.js' ]
    };`,
    'common.ts': "export default '__tests__/mytest.common.js$';",
  });

  const {stdout, stderr, exitCode} = runJest(
    DIR,
    ['--projects', 'alpha.config.ts', 'beta.config.ts'],
    {
      skipPkgJsonCheck: true,
    },
  );

  expect(stderr).toContain('PASS __tests__/mytest.alpha.js');
  expect(stderr).toContain('PASS __tests__/mytest.beta.js');
  expect(stderr).toContain('PASS __tests__/mytest.common.js');
  expect(stderr.replace('PASS __tests__/mytest.common.js', '')).toContain(
    'PASS __tests__/mytest.common.js',
  );
  expect(stderr).toContain('Test Suites: 4 passed, 4 total');
  expect(exitCode).toBe(0);
  expect(stdout).toBe('');
});

describe('config loader', () => {
  const config = `/** @jest-config-loader LOADER */
    enum Name { Config = 'from the loader' }
    export default {displayName: Name.Config};`;

  test('can be an installed package', () => {
    writeFiles(DIR, {
      'jest.config.ts': config.replace('LOADER', 'my-loader'),
      'node_modules/my-loader/index.js': `
        module.exports = () => async () => ({displayName: 'from the package'});`,
      'node_modules/my-loader/package.json': '{"name": "my-loader"}',
      'package.json': '{}',
    });

    expect(getConfig(DIR).configs[0].displayName).toMatchObject({
      name: 'from the package',
    });
  });

  test('can be an ES module that returns an ES module', () => {
    writeFiles(DIR, {
      'jest.config.ts': config.replace('LOADER', './loader.mjs'),
      'loader.mjs': `
        export default () => import('./other.mjs');`,
      'other.mjs': "export default {displayName: 'from the module'};",
      'package.json': '{}',
    });

    expect(getConfig(DIR).configs[0].displayName).toMatchObject({
      name: 'from the module',
    });
  });

  test('has to be installed', () => {
    writeFiles(DIR, {
      'jest.config.ts': config.replace('LOADER', 'missing-loader'),
      'package.json': '{}',
    });

    const {exitCode, stderr} = runJest(DIR, ['--showConfig']);

    expect(stderr).toContain(
      "Jest: Could not find the config loader 'missing-loader'",
    );
    expect(stderr).toContain("Cannot find module 'missing-loader'");
    expect(stderr).not.toContain('Require stack');
    expect(exitCode).toBe(1);
  });

  test('has to have its dependencies installed', () => {
    writeFiles(DIR, {
      'jest.config.ts': config.replace('LOADER', './loader.js'),
      'loader.js': "require('missing-dependency');",
      'package.json': '{}',
    });

    const {exitCode, stderr} = runJest(DIR, ['--showConfig']);

    expect(stderr).toContain(
      "Jest: Could not load the config loader './loader.js'",
    );
    expect(stderr).toContain("Cannot find module 'missing-dependency'");
    expect(exitCode).toBe(1);
  });

  test('can return an imported CommonJS file with a default export', () => {
    writeFiles(DIR, {
      'jest.config.ts': config.replace('LOADER', './loader.js'),
      'loader.js': "module.exports = () => import('./other.js');",
      'other.js': `
        Object.defineProperty(exports, '__esModule', {value: true});
        exports.default = {displayName: 'from CommonJS'};`,
      'package.json': '{}',
    });

    expect(getConfig(DIR).configs[0].displayName).toMatchObject({
      name: 'from CommonJS',
    });
  });

  test('shows where a loader failed', () => {
    writeFiles(DIR, {
      'jest.config.ts': config.replace('LOADER', './loader.js'),
      'loader.js': `
        module.exports = function load() {
          throw new Error('cannot load');
        };`,
      'package.json': '{}',
    });

    const {exitCode, stderr} = runJest(DIR, ['--showConfig']);

    expect(stderr).toContain("Jest: The config loader './loader.js' failed");
    expect(stderr).toMatch(/Error: cannot load\n\s+at .*load.*loader\.js:2:/);
    expect(exitCode).toBe(1);
  });
});

test('needs `jest.config.mts` for ESM syntax in a CommonJS package', () => {
  const config = "export default {displayName: 'esm'};";
  writeFiles(DIR, {
    'jest.config.ts': config,
    'package.json': '{"type": "commonjs"}',
  });

  const {exitCode, stderr} = runJest(DIR, ['--showConfig']);

  expect(stderr).toContain('Jest: Failed to parse the TypeScript config file');
  expect(stderr).toContain("Unexpected token 'export'");
  expect(exitCode).toBe(1);

  fs.renameSync(
    path.join(DIR, 'jest.config.ts'),
    path.join(DIR, 'jest.config.mts'),
  );

  expect(getConfig(DIR).configs[0].displayName).toMatchObject({name: 'esm'});
});
