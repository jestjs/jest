/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import {
  createOutsideJestVmPath,
  decodePossibleOutsideJestVmPath,
  findSiblingsWithFileExtension,
} from '../helpers';

describe('outsideJestVmPath', () => {
  test.each([
    '/plain/module.js',
    '/with space/module.js',
    '/with#hash/module.js',
    '/with?query/module.js',
  ])('round trips %s', filename => {
    expect(
      decodePossibleOutsideJestVmPath(createOutsideJestVmPath(filename)),
    ).toBe(filename);
  });

  test('leaves an ordinary specifier alone', () => {
    expect(decodePossibleOutsideJestVmPath('/plain/module.js')).toBeUndefined();
    expect(decodePossibleOutsideJestVmPath('jest-main')).toBeUndefined();
  });

  test('ignores the protocol without its authority delimiter', () => {
    expect(decodePossibleOutsideJestVmPath('jest-main:x.js')).toBeUndefined();
  });
});

describe('findSiblingsWithFileExtension', () => {
  let directory: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(tmpdir(), 'jest-siblings-'));
    for (const file of [
      '[id]/data.json',
      '[id]/data.txt',
      '[id]/database.json',
      // The glob "[id]/data.*" matches this one.
      'i/data.wrong',
    ]) {
      fs.mkdirSync(path.join(directory, path.dirname(file)), {recursive: true});
      fs.writeFileSync(path.join(directory, file), '');
    }
  });

  afterEach(() => {
    fs.rmSync(directory, {recursive: true});
  });

  const suggestions = (from: string, moduleName: string) =>
    findSiblingsWithFileExtension(
      ['js'],
      path.join(directory, from),
      moduleName,
    ).match(/(?<=\t').*(?=')/g);

  test('lists files with the same name and another extension', () => {
    expect(suggestions('[id]/a.js', './data')).toEqual([
      './data.json',
      './data.txt',
    ]);
    expect(suggestions('i/a.js', '../[id]/data')).toEqual([
      '../[id]/data.json',
      '../[id]/data.txt',
    ]);
  });

  test('finds nothing if no file or directory matches', () => {
    expect(suggestions('i/a.js', './other')).toBeNull();
    expect(suggestions('i/a.js', './missing/data')).toBeNull();
  });
});
