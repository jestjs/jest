/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import fs from 'graceful-fs';
import WatchmanWatcher from '../WatchmanWatcher';

const mockClients = [];
const mockWatchProject = jest.fn();
jest.mock('fb-watchman', () => {
  const {EventEmitter} = require('node:events');

  class Client extends EventEmitter {
    commands = [];

    constructor() {
      super();
      mockClients.push(this);
    }

    capabilityCheck(_capabilities, callback) {
      callback(null, {capabilities: {relative_root: true, wildmatch: true}});
    }

    command(args, callback) {
      this.commands.push(args);
      const [name, root] = args;
      if (name === 'watch-project') {
        callback(null, mockWatchProject(root));
      } else if (name === 'watch') {
        callback(null, {watch: root});
      } else if (name === 'clock') {
        callback(null, {clock: 'c:current'});
      } else {
        callback(null, {});
      }
    }

    end() {}
  }

  return {Client};
});
jest.mock('node:os', () => ({
  ...jest.requireActual('node:os'),
  platform: jest.fn(() => 'win32'),
}));
jest.mock('graceful-fs', () => ({
  ...jest.requireActual('graceful-fs'),
  existsSync: jest.fn(() => false),
  lstat: jest.fn(),
}));

const ROOT = path.resolve('/root');
const mockLstat = jest.mocked(fs.lstat);

function makeWatcher() {
  const watcher = Object.create(WatchmanWatcher.prototype);
  Object.assign(watcher, {
    capabilities: {relative_root: false, wildmatch: false},
    doIgnore: () => false,
    dot: true,
    globs: [],
    hasIgnore: false,
    root: ROOT,
  });
  return watcher;
}

function subscribedSince(client) {
  const options = client.commands.find(([name]) => name === 'subscribe')[3];
  return options.since;
}

describe('WatchmanWatcher', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClients.length = 0;
    mockWatchProject.mockImplementation(root => ({
      relative_path: '',
      watch: root,
    }));
  });

  describe('subscription clock', () => {
    const options = {
      console: {warn: jest.fn()},
      dot: true,
      getInitialClock: watchRoot =>
        watchRoot === ROOT ? 'c:crawl' : undefined,
      glob: [],
      ignored: undefined,
    };

    it('subscribes from the clock of the crawl', () => {
      // eslint-disable-next-line no-new
      new WatchmanWatcher(ROOT, options);

      expect(subscribedSince(mockClients[0])).toBe('c:crawl');
    });

    it('subscribes from the current clock when the crawl has none for the root', () => {
      // eslint-disable-next-line no-new
      new WatchmanWatcher(path.resolve('/other'), options);

      expect(subscribedSince(mockClients[0])).toBe('c:current');
    });

    it('subscribes from the clock of the last event after a reconnect', () => {
      // eslint-disable-next-line no-new
      new WatchmanWatcher(ROOT, options);
      mockClients[0].emit('subscription', {
        clock: 'c:last-event',
        files: [],
        subscription: 'jest-haste-map',
      });

      mockClients[0].emit('end');

      expect(subscribedSince(mockClients[1])).toBe('c:last-event');
    });

    it('does not subscribe from the clock of a message without files', () => {
      // eslint-disable-next-line no-new
      new WatchmanWatcher(ROOT, options);
      mockClients[0].emit('subscription', {
        clock: 'c:last-event',
        files: [],
        subscription: 'jest-haste-map',
      });
      mockClients[0].emit('subscription', {
        clock: 'c:state-enter',
        'state-enter': 'some-state',
        subscription: 'jest-haste-map',
      });

      mockClients[0].emit('end');

      expect(subscribedSince(mockClients[1])).toBe('c:last-event');
    });

    it('subscribes from the clock of the crawl after a reconnect without events', () => {
      // eslint-disable-next-line no-new
      new WatchmanWatcher(ROOT, options);

      mockClients[0].emit('end');

      expect(subscribedSince(mockClients[1])).toBe('c:crawl');
    });
  });

  it('subscribes to a project with its own `.watchmanconfig` directly', () => {
    const project = path.join(ROOT, 'project');
    mockWatchProject.mockReturnValue({
      relative_path: 'project/src',
      watch: ROOT,
    });
    jest
      .mocked(fs.existsSync)
      .mockImplementation(
        file => file === path.join(project, '.watchmanconfig'),
      );

    // eslint-disable-next-line no-new
    new WatchmanWatcher(path.join(project, 'src'), {
      getInitialClock: watchRoot =>
        watchRoot === project ? 'c:crawl' : undefined,
      glob: [],
    });

    const [, watchRoot, , options] = mockClients[0].commands.find(
      ([name]) => name === 'subscribe',
    );
    expect(watchRoot).toBe(project);
    expect(options).toMatchObject({relative_root: 'src', since: 'c:crawl'});
  });

  it('ignores EPERM when an outside process makes a file unreadable on Windows', () => {
    mockLstat.mockImplementation((_path, callback) => {
      callback(Object.assign(new Error('EPERM'), {code: 'EPERM'}), null);
    });

    const watcher = makeWatcher();
    const onError = jest.fn();
    watcher.on('error', onError);

    watcher.handleFileChange({exists: true, name: 'file.js', new: true});

    expect(onError).not.toHaveBeenCalled();
  });

  it('marks the events of a restarted watchman server', () => {
    const stat = {isDirectory: () => false};
    mockLstat.mockImplementation((_path, callback) => {
      callback(null, stat);
    });
    const watcher = makeWatcher();
    const onAll = jest.fn();
    watcher.on('all', onAll);

    watcher.handleChangeEvent({
      files: [{exists: true, name: 'listed.js', new: true}],
      is_fresh_instance: true,
      subscription: 'jest-haste-map',
    });
    watcher.handleChangeEvent({
      files: [{exists: true, name: 'created.js', new: true}],
      subscription: 'jest-haste-map',
    });

    expect(onAll.mock.calls).toEqual([
      ['add', 'listed.js', ROOT, stat, true],
      ['add', 'created.js', ROOT, stat, false],
    ]);
  });
});
