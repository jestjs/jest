/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import * as prompts from 'prompts';
import {runCreate} from '../runCreate';

jest.mock('prompts');
jest.mock('graceful-fs', () => {
  const actual =
    jest.requireActual<typeof import('graceful-fs')>('graceful-fs');
  return {
    ...actual,
    renameSync: jest.fn(actual.renameSync),
    writeFileSync: jest.fn(actual.writeFileSync),
  };
});

let root: string;
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  root = fs.mkdtempSync(
    path.join(fs.realpathSync.native(tmpdir()), 'create-jest-'),
  );
  fs.mkdirSync(path.join(root, 'child'));
  fs.writeFileSync(path.join(root, 'child/package.json'), '{}');
  fs.writeFileSync(path.join(root, 'jest.config.js'), '// parent');
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(prompts).mockReset();
  fs.rmSync(root, {recursive: true});
});

const answer = (useTypescript: boolean) =>
  jest
    .mocked(prompts)
    .mockResolvedValueOnce({continue: true})
    .mockResolvedValueOnce({scripts: true, useTypescript});

test.each([
  [false, ['jest.config.js', 'package.json']],
  [true, ['jest.config.ts', 'package.json']],
])(
  'replaces only the config of the project with {useTypescript: %s}',
  async (useTypescript, files) => {
    fs.writeFileSync(path.join(root, 'child/jest.config.js'), '// child');
    answer(useTypescript);

    await runCreate(path.join(root, 'child'));

    expect(fs.readdirSync(path.join(root, 'child')).sort()).toEqual(files);
    expect(read(`child/${files[0]}`)).toContain('const config');
    expect(read('jest.config.js')).toBe('// parent');
    const removals = jest
      .mocked(console.log)
      .mock.calls.filter(([message]) => String(message).includes('Removed'));
    expect(removals).toHaveLength(useTypescript ? 1 : 0);
  },
);

// Creating symbolic links needs extra rights on Windows.
const testWithLinks = process.platform === 'win32' ? test.skip : test;

testWithLinks(
  'replaces a symbolic link and keeps the config it points to',
  async () => {
    const config = path.join(root, 'child/jest.config.js');
    fs.symlinkSync('../jest.config.js', config);
    answer(false);

    await runCreate(path.join(root, 'child'));

    expect(fs.lstatSync(config).isSymbolicLink()).toBe(false);
    expect(read('child/jest.config.js')).toContain('const config');
    expect(read('jest.config.js')).toBe('// parent');
  },
);

testWithLinks.each([
  [false, ['jest.config.js', 'package.json']],
  [true, ['jest.config.ts', 'package.json']],
])(
  'replaces a symbolic link without a target with {useTypescript: %s}',
  async (useTypescript, files) => {
    fs.symlinkSync('../missing.js', path.join(root, 'child/jest.config.js'));
    answer(useTypescript);

    await runCreate(path.join(root, 'child'));

    expect(fs.readdirSync(path.join(root, 'child')).sort()).toEqual(files);
    expect(read(`child/${files[0]}`)).toContain('const config');
    expect(fs.existsSync(path.join(root, 'missing.js'))).toBe(false);
  },
);

test.each([
  ['written', false],
  ['written', true],
  ['renamed', false],
  ['renamed', true],
])(
  'keeps the old config and `package.json` if the new config cannot be %s with {useTypescript: %s}',
  async (step, useTypescript) => {
    const packageJson = '{"scripts": {"test": "other"}}';
    fs.writeFileSync(path.join(root, 'child/package.json'), packageJson);
    fs.writeFileSync(path.join(root, 'child/jest.config.js'), '// child');
    answer(useTypescript);
    if (step === 'written') {
      jest.mocked(fs.writeFileSync).mockImplementationOnce(file => {
        fs.writeFileSync(file, 'const');
        throw new Error('disk full');
      });
    } else {
      jest.mocked(fs.renameSync).mockImplementationOnce(() => {
        throw new Error('disk full');
      });
    }

    await expect(runCreate(path.join(root, 'child'))).rejects.toThrow(
      'disk full',
    );

    expect(fs.readdirSync(path.join(root, 'child')).sort()).toEqual([
      'jest.config.js',
      'package.json',
    ]);
    expect(read('child/jest.config.js')).toBe('// child');
    expect(read('child/package.json')).toBe(packageJson);
  },
);

test.each([
  [
    'jest.config.js, jest.config.ts',
    {'jest.config.js': '// js', 'jest.config.ts': '// ts'},
  ],
  [
    'the "jest" key of package.json, jest.config.js',
    {'jest.config.js': '// js', 'package.json': '{"jest": {"verbose": true}}'},
  ],
])(
  'throws before it changes anything if there is more than one config: %s',
  async (configs, files) => {
    for (const [file, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(root, 'child', file), content);
    }

    await expect(runCreate(path.join(root, 'child'))).rejects.toThrow(
      `Found more than one Jest config in ${path.join(root, 'child')}: ${configs}.`,
    );
    expect(prompts).not.toHaveBeenCalled();
    for (const [file, content] of Object.entries(files)) {
      expect(read(`child/${file}`)).toBe(content);
    }
  },
);
