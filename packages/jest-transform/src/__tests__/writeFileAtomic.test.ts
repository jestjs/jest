/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'node:os';
import * as path from 'node:path';
import * as fs from 'graceful-fs';
import writeFileAtomic from '../writeFileAtomic';

jest.mock('graceful-fs', () => {
  const actual =
    jest.requireActual<typeof import('graceful-fs')>('graceful-fs');
  return {
    ...actual,
    rmSync: jest.fn(actual.rmSync),
    writeFileSync: jest.fn(actual.writeFileSync),
  };
});

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(tmpdir(), 'jest-write-file-atomic-'));
});

afterEach(() => {
  fs.rmSync(directory, {force: true, recursive: true});
});

test('creates and replaces a file without leaving a temporary one', () => {
  const file = path.join(directory, 'file');

  writeFileAtomic(file, 'first');
  writeFileAtomic(file, 'second ✓');

  expect(fs.readFileSync(file, 'utf8')).toBe('second ✓');
  expect(fs.readdirSync(directory)).toEqual(['file']);
});

test('keeps the original file and removes a partially written temporary file', () => {
  const file = path.join(directory, 'file');
  const {writeFileSync} = jest.requireActual<typeof fs>('graceful-fs');
  writeFileSync(file, 'original');
  jest.mocked(fs.writeFileSync).mockImplementationOnce(temporaryPath => {
    writeFileSync(temporaryPath, 'part');
    throw Object.assign(new Error('disk full'), {code: 'ENOSPC'});
  });

  expect(() => writeFileAtomic(file, 'partial')).toThrow(
    expect.objectContaining({code: 'ENOSPC'}),
  );
  expect(fs.readFileSync(file, 'utf8')).toBe('original');
  expect(fs.readdirSync(directory)).toEqual(['file']);
});

test('removes the temporary file when the rename fails', () => {
  const target = path.join(directory, 'target');
  fs.mkdirSync(path.join(target, 'child'), {recursive: true});

  expect(() => writeFileAtomic(target, 'data')).toThrow(
    expect.objectContaining({syscall: 'rename'}),
  );
  expect(fs.readdirSync(directory)).toEqual(['target']);
});

test('throws the original error when the directory does not exist', () => {
  expect(() =>
    writeFileAtomic(path.join(directory, 'missing', 'file'), 'data'),
  ).toThrow(expect.objectContaining({code: 'ENOENT', syscall: 'open'}));
});

test('throws the original error when the cleanup fails too', () => {
  const target = path.join(directory, 'target');
  fs.mkdirSync(path.join(target, 'child'), {recursive: true});
  jest.mocked(fs.rmSync).mockImplementationOnce(() => {
    throw Object.assign(new Error('busy'), {code: 'EBUSY'});
  });

  expect(() => writeFileAtomic(target, 'data')).toThrow(
    expect.objectContaining({syscall: 'rename'}),
  );
  expect(fs.rmSync).toHaveBeenCalledWith(expect.any(String), {force: true});
});
