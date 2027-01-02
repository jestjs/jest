/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Stats} from 'graceful-fs';
import {createEmptyMap} from '../../lib/util';
import type {ChangeEvent, InternalHasteMap} from '../../types';
import {type Callbacks, ChangeQueue} from '../ChangeQueue';

jest.useFakeTimers();

const INTERVAL = 30; // matches CHANGE_INTERVAL in ChangeQueue

const ROOT = path.join('/', 'root');

function makeCallbacks(overrides: Partial<Callbacks> = {}): Callbacks {
  return {
    cleanup: jest.fn(),
    emit: jest.fn<(event: ChangeEvent) => void>(),
    hasListeners: () => true,
    ignore: jest.fn((_filePath: string) => false),
    ignoreInCrawl: (filePath: string) => filePath.includes('node_modules'),
    mocksPattern: null,
    onError: jest.fn(),
    platforms: [],
    processFile: jest.fn(
      (_hasteMap: InternalHasteMap, _filePath: string) => null,
    ),
    recoverDuplicates: jest.fn(),
    rootDir: ROOT,
    ...overrides,
  };
}

const STAT = {
  isDirectory: () => false,
  mtime: {getTime: () => 1000} as Date,
  size: 42,
} as unknown as Stats;

describe('ChangeQueue', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('drops a change event when the file mtime is unchanged', async () => {
    const hasteMap = createEmptyMap();
    hasteMap.files.set(path.join('src', 'Banana.js'), [
      'Banana',
      1000,
      42,
      1,
      '',
      null,
    ]);
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('change', path.join('src', 'Banana.js'), ROOT, STAT);

    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.emit).not.toHaveBeenCalled();
    queue.stop();
  });

  it('keeps a change event when the size changed and the mtime did not', async () => {
    const hasteMap = createEmptyMap();
    const banana = path.join('src', 'Banana.js');
    hasteMap.files.set(banana, ['Banana', 1000, 40, 1, '', null]);
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('change', banana, ROOT, STAT);

    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);
    await Promise.resolve();

    expect(callbacks.emit).toHaveBeenCalledTimes(1);
    queue.stop();
  });

  it('drops an add event for a tracked file with the same mtime and size', async () => {
    const hasteMap = createEmptyMap();
    const banana = path.join('src', 'Banana.js');
    hasteMap.files.set(banana, ['Banana', 1000, 42, 1, '', null]);
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('add', banana, ROOT, STAT);

    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.emit).not.toHaveBeenCalled();
    queue.stop();
  });

  it('drops an add event for a file that watchman tracked with a truncated mtime', async () => {
    const hasteMap = createEmptyMap();
    const banana = path.join('src', 'Banana.js');
    hasteMap.files.set(banana, ['Banana', 1000, 42, 1, '', null]);
    const callbacks = makeCallbacks();
    const stat = {
      isDirectory: () => false,
      mtime: {getTime: () => 1001} as Date,
      size: 42,
    } as unknown as Stats;

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('add', banana, ROOT, stat);

    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.emit).not.toHaveBeenCalled();
    queue.stop();
  });

  it('drops an add event from a restarted watchman server for a file the crawl skips', async () => {
    const callbacks = makeCallbacks();
    const queue = new ChangeQueue(createEmptyMap(), ['js'], callbacks);
    queue.start();

    queue.onChange(
      'add',
      path.join('node_modules', 'dep.js'),
      ROOT,
      STAT,
      true,
    );
    queue.onChange('add', path.join('src', 'Apple.js'), ROOT, STAT, true);

    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    const event = jest.mocked(callbacks.emit).mock.calls[0][0];
    expect(event.eventsQueue.map(change => change.filePath)).toEqual([
      path.join(ROOT, 'src', 'Apple.js'),
    ]);
    queue.stop();
  });

  it('keeps an add event for a file the crawl skips', async () => {
    const callbacks = makeCallbacks();
    const queue = new ChangeQueue(createEmptyMap(), ['js'], callbacks);
    queue.start();

    queue.onChange('add', path.join('node_modules', 'dep.js'), ROOT, STAT);

    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    const event = jest.mocked(callbacks.emit).mock.calls[0][0];
    expect(event.eventsQueue.map(change => change.filePath)).toEqual([
      path.join(ROOT, 'node_modules', 'dep.js'),
    ]);
    queue.stop();
  });

  it('deduplicates events with the same type/path/mtime key', async () => {
    const hasteMap = createEmptyMap();
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();

    queue.onChange('add', path.join('src', 'Apple.js'), ROOT, STAT);
    await Promise.resolve();
    queue.onChange('add', path.join('src', 'Apple.js'), ROOT, STAT);
    await Promise.resolve();

    jest.advanceTimersByTime(INTERVAL);

    const [event] = jest.mocked(callbacks.emit).mock.calls[0];
    expect(event.eventsQueue).toHaveLength(1);
    queue.stop();
  });

  it('keeps a second event with the same mtime and another size', async () => {
    const hasteMap = createEmptyMap();
    const apple = path.join('src', 'Apple.js');
    hasteMap.files.set(apple, ['Apple', 1000, 40, 1, '', null]);
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();

    queue.onChange('change', apple, ROOT, STAT);
    await Promise.resolve();
    queue.onChange('change', apple, ROOT, {...STAT, size: 43} as Stats);
    await Promise.resolve();
    await Promise.resolve();

    jest.advanceTimersByTime(INTERVAL);

    const [event] = jest.mocked(callbacks.emit).mock.calls[0];
    expect(event.hasteFS.getSize(path.join(ROOT, apple))).toBe(43);
    queue.stop();
  });

  it('keeps the last event of each path until something listens', async () => {
    const emit = jest.fn<(event: ChangeEvent) => void>();
    const hasListeners = jest.fn(() => false);
    const queue = new ChangeQueue(
      createEmptyMap(),
      ['js'],
      makeCallbacks({emit, hasListeners}),
    );
    const mango = path.join('src', 'Mango.js');
    queue.start();
    queue.onChange('add', mango, ROOT, STAT);
    await jest.advanceTimersByTimeAsync(INTERVAL);
    queue.onChange('delete', mango, ROOT);
    await jest.advanceTimersByTimeAsync(INTERVAL);
    expect(emit).not.toHaveBeenCalled();

    hasListeners.mockReturnValue(true);
    jest.advanceTimersByTime(INTERVAL * 2);

    expect(emit).toHaveBeenCalledTimes(1);
    const [event] = emit.mock.calls[0];
    expect(event.eventsQueue).toEqual([
      {filePath: path.join(ROOT, mango), type: 'delete'},
    ]);
    queue.stop();
  });

  it('emits a ChangeEvent when the interval fires with queued events', async () => {
    const hasteMap = createEmptyMap();
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('add', path.join('src', 'Mango.js'), ROOT, STAT);
    await Promise.resolve();

    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.emit).toHaveBeenCalledTimes(1);
    const [event] = jest.mocked(callbacks.emit).mock.calls[0];
    expect(event.eventsQueue).toHaveLength(1);
    expect(event.eventsQueue[0]).toMatchObject({
      filePath: path.join(ROOT, 'src', 'Mango.js'),
      type: 'add',
    });
    queue.stop();
  });

  it('does not emit when there are no queued events', () => {
    const hasteMap = createEmptyMap();
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.emit).not.toHaveBeenCalled();
    queue.stop();
  });

  it('calls recoverDuplicates when a known file is deleted', async () => {
    const hasteMap = createEmptyMap();
    hasteMap.files.set(path.join('src', 'Banana.js'), [
      'Banana',
      999,
      42,
      1,
      '',
      null,
    ]);
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('delete', path.join('src', 'Banana.js'), ROOT, undefined);
    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.recoverDuplicates).toHaveBeenCalledWith(
      expect.anything(),
      path.join('src', 'Banana.js'),
      'Banana',
    );
    queue.stop();
  });

  // Deletes emit even for paths the haste map never tracked (e.g.
  // node_modules files from before _watch() enables retainAllFiles) —
  // matching the emit-regardless behavior changes to such files get.
  it('emits a delete event for an untracked path', async () => {
    const hasteMap = createEmptyMap();
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('delete', path.join('src', 'Ghost.js'), ROOT, undefined);
    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.emit).toHaveBeenCalledTimes(1);
    queue.stop();
  });

  it('emits a delete event for a tracked path', async () => {
    const hasteMap = createEmptyMap();
    hasteMap.files.set(path.join('src', 'Banana.js'), [
      'Banana',
      999,
      42,
      1,
      '',
      null,
    ]);
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('delete', path.join('src', 'Banana.js'), ROOT, undefined);
    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.emit).toHaveBeenCalledTimes(1);
    const [event] = jest.mocked(callbacks.emit).mock.calls[0];
    expect(event.eventsQueue[0]).toMatchObject({
      filePath: path.join(ROOT, 'src', 'Banana.js'),
      type: 'delete',
    });
    queue.stop();
  });

  describe('deleted directories', () => {
    const METADATA = ['', 999, 42, 1, '', null] as const;

    async function deleteDirectory(
      trackedFiles: Array<string>,
      directory: string,
      overrides: Partial<Callbacks> = {},
    ) {
      const hasteMap = createEmptyMap();
      for (const file of trackedFiles) {
        hasteMap.files.set(file, [...METADATA]);
      }
      const callbacks = makeCallbacks(overrides);

      const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
      queue.start();
      queue.onChange('delete', directory, ROOT, undefined);
      await Promise.resolve();
      jest.advanceTimersByTime(INTERVAL);
      queue.stop();

      return jest.mocked(callbacks.emit).mock.calls.map(([event]) => event);
    }

    it('removes the tracked files inside the directory', async () => {
      const inside = path.join('src', 'pkg', 'index.js');
      const nested = path.join('src', 'pkg', 'lib', 'a.js');
      const sibling = path.join('src', 'pkg-other.js');

      const [event] = await deleteDirectory(
        [inside, nested, sibling],
        path.join('src', 'pkg'),
      );

      expect(event.eventsQueue).toEqual([
        {filePath: path.join(ROOT, inside), stat: undefined, type: 'delete'},
        {filePath: path.join(ROOT, nested), stat: undefined, type: 'delete'},
      ]);
      expect(event.hasteFS.exists(path.join(ROOT, inside))).toBe(false);
      expect(event.hasteFS.exists(path.join(ROOT, nested))).toBe(false);
      expect(event.hasteFS.exists(path.join(ROOT, sibling))).toBe(true);
    });

    it('removes the tracked files inside a directory whose own path `ignore` rejects', async () => {
      const inside = path.join('packages', 'keep', 'index.js');
      const keepDirectory = path.join('packages', 'keep') + path.sep;

      const [event] = await deleteDirectory(
        [inside],
        path.join('packages', 'keep'),
        {
          ignore: filePath =>
            filePath.includes('packages') && !filePath.includes(keepDirectory),
        },
      );

      expect(event.hasteFS.exists(path.join(ROOT, inside))).toBe(false);
    });

    it('removes the tracked files inside a directory named like a file', async () => {
      const inside = path.join('node_modules', 'chart.js', 'main.js');

      const [event] = await deleteDirectory(
        [inside],
        path.join('node_modules', 'chart.js'),
      );

      expect(event.hasteFS.exists(path.join(ROOT, inside))).toBe(false);
    });

    it('emits nothing when no tracked file is inside the path', async () => {
      const events = await deleteDirectory(
        [path.join('src', 'index.js')],
        path.join('src', 'assets'),
      );

      expect(events).toEqual([]);
    });
  });

  it('removes the files that a created directory replaced', async () => {
    const hasteMap = createEmptyMap();
    const gone = path.join('src', 'pkg', 'gone.js');
    hasteMap.files.set(gone, ['', 999, 42, 1, '', null]);
    const callbacks = makeCallbacks();
    const directoryStat = {isDirectory: () => true} as unknown as Stats;

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('add', path.join('src', 'pkg'), ROOT, directoryStat);

    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);
    queue.stop();

    const [event] = jest.mocked(callbacks.emit).mock.calls[0];
    expect(event.eventsQueue).toEqual([
      {filePath: path.join(ROOT, gone), stat: undefined, type: 'delete'},
    ]);
    expect(event.hasteFS.exists(path.join(ROOT, gone))).toBe(false);
  });

  describe('extension filtering', () => {
    async function emitAdd(extensions: Array<string>, fileName: string) {
      const hasteMap = createEmptyMap();
      const callbacks = makeCallbacks();

      const queue = new ChangeQueue(hasteMap, extensions, callbacks);
      queue.start();
      queue.onChange('add', path.join('src', fileName), ROOT, STAT);
      await Promise.resolve();
      jest.advanceTimersByTime(INTERVAL);
      queue.stop();

      return callbacks.emit;
    }

    it.each(['Apple.js', 'Apple.test.js'])(
      'accepts %s when `js` is configured',
      fileName =>
        expect(emitAdd(['js'], fileName)).resolves.toHaveBeenCalledTimes(1),
    );

    // `endsWith(ext)` matched any path whose final characters happened to
    // spell the extension, so a longer extension or a bare name ending in
    // those letters slipped through.
    it.each(['Apple.mjs', 'Apple.cjs', 'myjs', 'Apple.jsx'])(
      'rejects %s when only `js` is configured',
      fileName =>
        expect(emitAdd(['js'], fileName)).resolves.not.toHaveBeenCalled(),
    );

    it('accepts a file whose extension is one of several configured', () =>
      expect(
        emitAdd(['js', 'mjs'], 'Apple.mjs'),
      ).resolves.toHaveBeenCalledTimes(1));

    it('rejects a file with no extension', () =>
      expect(emitAdd(['js'], 'Makefile')).resolves.not.toHaveBeenCalled());
  });

  describe('duplicate manual mocks', () => {
    const MOCK_A = path.join('a', '__mocks__', 'foo.js');
    const MOCK_B = path.join('b', '__mocks__', 'foo.js');

    function hasteMapWithBothMocks(owner: string) {
      const hasteMap = createEmptyMap();
      for (const mockPath of [MOCK_A, MOCK_B]) {
        hasteMap.files.set(mockPath, ['', 1000, 42, 1, '', null]);
      }
      hasteMap.mocks.set('foo', owner);
      hasteMap.mockDuplicates.set('foo', new Set([MOCK_A, MOCK_B]));
      return hasteMap;
    }

    async function deleteAndEmit(hasteMap: InternalHasteMap, target: string) {
      const callbacks = makeCallbacks({mocksPattern: /__mocks__/});
      const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
      queue.start();
      queue.onChange('delete', target, ROOT, undefined);
      await Promise.resolve();
      jest.advanceTimersByTime(INTERVAL);
      queue.stop();

      const [event] = jest.mocked(callbacks.emit).mock.calls[0];
      return event.moduleMap;
    }

    it('falls back to the surviving file when the resolved mock is deleted', async () => {
      const moduleMap = await deleteAndEmit(
        hasteMapWithBothMocks(MOCK_A),
        MOCK_A,
      );

      expect(moduleMap.getMockModule('foo')).toBe(path.join(ROOT, MOCK_B));
    });

    // `FileProcessor` lets the last processed claimant win, so watch mode has to
    // promote the newest survivor or it disagrees with a restart.
    it('promotes the last surviving claimant, not the first', async () => {
      const MOCK_C = path.join('c', '__mocks__', 'foo.js');
      const hasteMap = createEmptyMap();
      for (const mockPath of [MOCK_A, MOCK_B, MOCK_C]) {
        hasteMap.files.set(mockPath, ['', 1000, 42, 1, '', null]);
      }
      hasteMap.mocks.set('foo', MOCK_C);
      hasteMap.mockDuplicates.set('foo', new Set([MOCK_A, MOCK_B, MOCK_C]));

      const moduleMap = await deleteAndEmit(hasteMap, MOCK_C);

      expect(moduleMap.getMockModule('foo')).toBe(path.join(ROOT, MOCK_B));
    });

    it('leaves the resolved mock alone when a different claimant is deleted', async () => {
      const moduleMap = await deleteAndEmit(
        hasteMapWithBothMocks(MOCK_A),
        MOCK_B,
      );

      expect(moduleMap.getMockModule('foo')).toBe(path.join(ROOT, MOCK_A));
    });

    it('drops the mock when the deleted file was the only claimant', async () => {
      const hasteMap = createEmptyMap();
      hasteMap.files.set(MOCK_A, ['', 1000, 42, 1, '', null]);
      hasteMap.mocks.set('foo', MOCK_A);

      const moduleMap = await deleteAndEmit(hasteMap, MOCK_A);

      expect(moduleMap.getMockModule('foo')).toBeUndefined();
    });
  });

  it('drops a deleted mock that a mock resolver named', async () => {
    const mockPath = path.join('mocks', 'react.js');
    const hasteMap = createEmptyMap();
    hasteMap.files.set(mockPath, ['', 1000, 42, 1, '', null]);
    hasteMap.mocks.set('react', mockPath);
    const callbacks = makeCallbacks({
      mockResolver: {
        modulePathForConsistencyCheck: '',
        resolveMockPath: () => null,
        resolveModulePath: () => 'react',
      },
    });

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.onChange('delete', mockPath, ROOT, undefined);
    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);
    queue.stop();

    const [event] = jest.mocked(callbacks.emit).mock.calls[0];
    expect(event.moduleMap.getMockModule('react')).toBeUndefined();
  });

  it('stop() clears the interval so no further emissions occur', async () => {
    const hasteMap = createEmptyMap();
    const callbacks = makeCallbacks();

    const queue = new ChangeQueue(hasteMap, ['js'], callbacks);
    queue.start();
    queue.stop();

    queue.onChange('add', path.join('src', 'Apple.js'), ROOT, STAT);
    await Promise.resolve();
    jest.advanceTimersByTime(INTERVAL);

    expect(callbacks.emit).not.toHaveBeenCalled();
  });
});
