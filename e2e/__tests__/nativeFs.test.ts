/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {cleanup, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(tmpdir(), 'jest-native-fs');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('`expect` does not patch `fs` and `process`', () => {
  const {stdout} = spawnSync(
    process.execPath,
    [
      '-e',
      `const fs = require('fs');
      const read = () => [process.cwd, process.chdir, fs.close, fs.closeSync];
      const before = read();
      require(${JSON.stringify(require.resolve('expect'))});
      const changed = read().filter((fn, index) => fn !== before[index]);
      process.stdout.write(String(changed.length));`,
    ],
    {encoding: 'utf8'},
  );

  expect(stdout).toBe('0');
});

test('Jest reads and writes files while a test mocks `fs`', () => {
  writeFiles(DIR, {
    'a.test.js': `
      const fs = require('fs');

      for (const name of [
        'existsSync',
        'mkdirSync',
        'readFileSync',
        'unlinkSync',
        'writeFileSync',
      ]) {
        const original = fs[name];
        jest.spyOn(fs, name).mockImplementation((file, ...args) => {
          // Node also loads modules with these functions.
          if (String(file).startsWith(__dirname)) {
            throw new Error('mocked ' + name);
          }
          return original(file, ...args);
        });
      }

      test('writes a snapshot', () => {
        expect(1).toMatchSnapshot();
      });

      test('fails', () => {
        expect(1).toBe(2);
      });
    `,
    'package.json': JSON.stringify({jest: {testEnvironment: 'node'}}),
  });

  const {stderr} = runJest(DIR, ['--ci=false']);

  expect(stderr).not.toContain('mocked');
  expect(stderr).toContain('1 snapshot written');
  expect(stderr).toContain('expect(1).toBe(2);');
});
