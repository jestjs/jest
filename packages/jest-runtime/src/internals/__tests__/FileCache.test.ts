/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as fs from 'graceful-fs';
import {FileCache} from '../FileCache';

jest.mock('graceful-fs', () => ({
  readFileSync: jest.fn(),
  statSync: jest.fn(),
}));

const readFileSync = fs.readFileSync as jest.MockedFunction<
  typeof fs.readFileSync
>;

const statSync = jest.mocked(fs.statSync);

// `readFileSync` is overloaded, so an implementation returning a string does
// not satisfy its type directly.
function mockFileContents(read: (filename: string) => string) {
  readFileSync.mockImplementation(read as unknown as typeof fs.readFileSync);
}

function mockModifiedTime(mtimeMs: number) {
  statSync.mockReturnValue({mtimeMs} as fs.Stats);
}

describe('FileCache', () => {
  beforeEach(() => {
    readFileSync.mockReset();
    statSync.mockReset();
  });

  test('readFileBuffer reads once and caches by filename', () => {
    const buffer = Buffer.from('hello');
    readFileSync.mockReturnValue(buffer);
    const cache = new FileCache(new Map());

    expect(cache.readFileBuffer('/a.js')).toBe(buffer);
    expect(cache.readFileBuffer('/a.js')).toBe(buffer);
    expect(readFileSync).toHaveBeenCalledTimes(1);
    expect(readFileSync).toHaveBeenCalledWith('/a.js');
  });

  test('readFile caches an empty file instead of reading it again', () => {
    mockFileContents(() => '');
    const cache = new FileCache(new Map());

    expect(cache.readFile('/empty.js')).toBe('');
    expect(cache.readFile('/empty.js')).toBe('');
    expect(readFileSync).toHaveBeenCalledTimes(1);
  });

  test('readFile reads the file as text once and caches the string', () => {
    mockFileContents(() => 'hello');
    const cache = new FileCache(new Map());

    expect(cache.readFile('/a.js')).toBe('hello');
    expect(cache.readFile('/a.js')).toBe('hello');
    expect(readFileSync).toHaveBeenCalledTimes(1);
    expect(readFileSync).toHaveBeenCalledWith('/a.js', 'utf8');
  });

  test('readFile prefers a pre-populated entry in the shared string cache', () => {
    const shared = new Map<string, string>([['/a.js', 'pre-populated']]);
    const cache = new FileCache(shared);

    expect(cache.readFile('/a.js')).toBe('pre-populated');
    expect(readFileSync).not.toHaveBeenCalled();
  });

  test('the constructor-provided string Map is shared (writes are visible to the caller)', () => {
    const shared = new Map<string, string>();
    mockFileContents(() => 'hello');
    const cache = new FileCache(shared);

    cache.readFile('/a.js');
    expect(shared.get('/a.js')).toBe('hello');
  });

  test('clear() drops both string and buffer caches and clears the shared map', () => {
    const shared = new Map<string, string>();
    readFileSync.mockReturnValue(Buffer.from('hello'));
    const cache = new FileCache(shared);

    cache.readFile('/a.js');
    cache.readFileBuffer('/b.js');
    expect(shared.size).toBe(1);
    expect(readFileSync).toHaveBeenCalledTimes(2);

    cache.clear();
    expect(shared.size).toBe(0);

    cache.readFile('/a.js');
    cache.readFileBuffer('/b.js');
    expect(readFileSync).toHaveBeenCalledTimes(4);
  });

  describe('readInternalFile', () => {
    test('reads a file once for every cache in the worker', () => {
      mockModifiedTime(1);
      mockFileContents(() => 'hello');

      expect(new FileCache(new Map()).readInternalFile('/once.js')).toBe(
        'hello',
      );
      expect(new FileCache(new Map()).readInternalFile('/once.js')).toBe(
        'hello',
      );
      expect(readFileSync).toHaveBeenCalledTimes(1);
    });

    test('survives clear()', () => {
      mockModifiedTime(1);
      mockFileContents(() => 'hello');
      const cache = new FileCache(new Map());

      cache.readInternalFile('/cleared.js');
      cache.clear();
      cache.readInternalFile('/cleared.js');

      expect(readFileSync).toHaveBeenCalledTimes(1);
    });

    test('reads the file again after it was written', () => {
      const cache = new FileCache(new Map());

      mockModifiedTime(1);
      mockFileContents(() => 'before');
      expect(cache.readInternalFile('/written.js')).toBe('before');

      mockModifiedTime(2);
      mockFileContents(() => 'after');
      expect(cache.readInternalFile('/written.js')).toBe('after');
    });
  });
});
