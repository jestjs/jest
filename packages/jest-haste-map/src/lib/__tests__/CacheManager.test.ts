/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {deserialize, serialize} from 'node:v8';
import {lutimesSync, readFileSync, writeFileSync} from 'graceful-fs';
import {CacheManager} from '../CacheManager';
import {createEmptyMap} from '../util';

jest.mock('graceful-fs');

const mockReadFileSync = readFileSync as jest.MockedFunction<
  typeof readFileSync
>;
const mockWriteFileSync = writeFileSync as jest.MockedFunction<
  typeof writeFileSync
>;

describe('CacheManager', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('path getter returns the constructor argument', () => {
    const cm = new CacheManager('/tmp/cache-path');
    expect(cm.path).toBe('/tmp/cache-path');
  });

  describe('read', () => {
    it('deserializes and returns the cached haste map', () => {
      const map = createEmptyMap();
      map.mocks.set('Banana', 'fruits/Banana.js');
      mockReadFileSync.mockReturnValue(serialize(map) as any);

      const result = new CacheManager('/cache').read();
      expect(result.mocks.get('Banana')).toBe('fruits/Banana.js');
    });

    // Keeping such a cache would read as "no duplicate mocks anywhere", which
    // watch mode cannot tell apart from genuinely having none.
    it('discards a cache written before mockDuplicates existed', () => {
      const legacy = createEmptyMap();
      legacy.files.set('fruits/Banana.js', ['Banana', 0, 0, 1, '', null]);
      delete (legacy as Partial<typeof legacy>).mockDuplicates;
      mockReadFileSync.mockReturnValue(serialize(legacy) as any);

      const result = new CacheManager('/cache').read();

      expect(result).toEqual(createEmptyMap());
      expect(result.files.size).toBe(0);
    });

    it('returns an empty map when the cache file does not exist', () => {
      mockReadFileSync.mockImplementation(() => {
        throw Object.assign(new Error('ENOENT'), {code: 'ENOENT'});
      });

      const result = new CacheManager('/cache').read();
      expect(result).toEqual(createEmptyMap());
    });
  });

  describe('markUsed', () => {
    it('sets the modification time of the cache file to now', () => {
      const before = Date.now();

      new CacheManager('/cache').markUsed();

      const [calledPath, , modified] = jest.mocked(lutimesSync).mock.calls[0];
      expect(calledPath).toBe('/cache');
      expect(new Date(modified).getTime()).toBeGreaterThanOrEqual(before);
      expect(new Date(modified).getTime()).toBeLessThanOrEqual(Date.now());
    });

    // Guards that a failure to record the use doesn't fail the build.
    it('ignores a missing cache file', () => {
      jest.mocked(lutimesSync).mockImplementationOnce(() => {
        throw Object.assign(new Error('ENOENT'), {code: 'ENOENT'});
      });

      expect(() => new CacheManager('/cache').markUsed()).not.toThrow();
    });
  });

  describe('persist', () => {
    it('writes the serialized haste map to the cache path', () => {
      const map = createEmptyMap();
      map.files.set('fruits/Banana.js', ['Banana', 0, 0, 0, '', null]);

      new CacheManager('/cache').persist(map);

      expect(mockWriteFileSync).toHaveBeenCalledTimes(1);
      const [calledPath, calledData] = mockWriteFileSync.mock.calls[0];
      expect(calledPath).toBe('/cache');
      const deserialized = deserialize(calledData as Buffer);
      expect(deserialized.files.get('fruits/Banana.js')).toEqual([
        'Banana',
        0,
        0,
        0,
        '',
        null,
      ]);
    });
  });
});
