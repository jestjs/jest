/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

'use strict';

jest.mock('child_process', () => ({
  spawn: jest.fn((cmd, args) => {
    let closeCallback;
    return {
      on: jest.fn().mockImplementation((event, callback) => {
        if (event === 'exit') {
          callback(mockSpawnExit, null);
        }
      }),
      stdout: {
        on: jest.fn().mockImplementation((event, callback) => {
          if (event === 'data') {
            setTimeout(() => {
              callback(mockResponse);
              setTimeout(closeCallback, 0);
            }, 0);
          } else if (event === 'close') {
            closeCallback = callback;
          }
        }),
        setEncoding: jest.fn(),
      },
    };
  }),
}));

jest.mock('graceful-fs', () => {
  const slash = require('slash');
  let mtime = 32;
  const size = 42;
  const stat = (path, callback) => {
    setTimeout(
      () =>
        callback(null, {
          isDirectory() {
            return slash(path).endsWith('/directory');
          },
          isSymbolicLink() {
            return slash(path).endsWith('symlink');
          },
          // Node gives fractions here, and rounds them for `mtime`.
          mtimeMs: mtime++ - 0.4,
          size,
        }),
      0,
    );
  };
  return {
    lstat: jest.fn(stat),
    readdir: jest.fn((dir, options, callback) => {
      // readdir has an optional `options` arg that's in the middle of the args list.
      // we always provide it in practice, but let's try to handle the case where it's not
      // provided too
      if (callback === undefined) {
        if (typeof options === 'function') {
          callback = options;
        }
        throw new Error('readdir: callback is not a function!');
      }

      const normalizedDir = slash(dir).replace(/\/+$/, '');
      if (normalizedDir === '/project/fruits') {
        setTimeout(
          () =>
            callback(null, [
              {
                isDirectory: () => true,
                isFile: () => false,
                isSymbolicLink: () => false,
                name: 'directory',
              },
              {
                isDirectory: () => false,
                isFile: () => true,
                isSymbolicLink: () => false,
                name: 'tomato.js',
              },
              {
                isDirectory: () => false,
                isFile: () => false,
                isSymbolicLink: () => true,
                name: 'symlink',
              },
            ]),
          0,
        );
      } else if (normalizedDir === '/project/fruits/directory') {
        setTimeout(
          () =>
            callback(null, [
              {
                isDirectory: () => false,
                isFile: () => true,
                isSymbolicLink: () => false,
                name: 'strawberry.js',
              },
            ]),
          0,
        );
      } else if (normalizedDir === '/error') {
        setTimeout(() => callback({code: 'ENOTDIR'}, undefined), 0);
      }
    }),
    readdirSync: jest.fn(() => []),
    realpath: jest.fn(),
    realpathSync: jest.fn(),
    stat: jest.fn(stat),
  };
});

const pearMatcher = path => /pear/.test(path);
const normalize = path =>
  process.platform === 'win32' ? path.replaceAll('/', '\\') : path;
const createMap = obj =>
  new Map(Object.entries(obj).map(([key, value]) => [normalize(key), value]));

const PRUNE_VCS_DIRECTORIES = [
  '(',
  '-name',
  '.git',
  '-o',
  '-name',
  '.hg',
  '-o',
  '-name',
  '.sl',
  ')',
  '-prune',
  '-o',
];
const PRUNE_IGNORED_DIRECTORIES = [
  '(',
  '-name',
  'node_modules',
  '-o',
  ...PRUNE_VCS_DIRECTORIES.slice(1),
];
const FIND_OPTIONS = {stdio: ['ignore', 'pipe', 'ignore']};

const rootDir = '/project';
let mockResponse;
let mockSpawnExit;
let nodeCrawl;
let childProcess;

describe('node crawler', () => {
  beforeEach(() => {
    jest.resetModules();

    mockResponse = [
      '/project/fruits/pear.js',
      '/project/fruits/strawberry.js',
      '/project/fruits/tomato.js',
    ].join('\0');

    mockSpawnExit = 0;
  });

  it('crawls for files based on patterns', async () => {
    childProcess = require('child_process');
    nodeCrawl = require('../node').nodeCrawl;

    mockResponse = [
      '/project/fruits/pear.js',
      '/project/fruits/strawberry.js',
      '/project/fruits/tomato.js',
      '/project/vegetables/water\nmelon.json',
      '',
    ].join('\0');

    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {
        files: new Map(),
      },
      extensions: ['js', 'json'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits', '/project/vegetables'],
    });

    expect(childProcess.spawn).toHaveBeenLastCalledWith(
      'find',
      [
        '/project/fruits',
        '/project/vegetables',
        ...PRUNE_IGNORED_DIRECTORIES,
        '-type',
        'f',
        '(',
        '-name',
        '*.js',
        '-o',
        '-name',
        '*.json',
        ')',
        '-print0',
      ],
      FIND_OPTIONS,
    );

    expect(hasteMap.files).not.toBeNull();

    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/strawberry.js': ['', 32, 42, 0, '', null],
        'fruits/tomato.js': ['', 33, 42, 0, '', null],
        'vegetables/water\nmelon.json': ['', 34, 42, 0, '', null],
      }),
    );

    expect(removedFiles).toEqual(new Map());
  });

  it('updates only changed files', async () => {
    nodeCrawl = require('../node').nodeCrawl;

    // In this test sample, strawberry is changed and tomato is unchanged
    const tomato = ['', 33, 42, 1, '', null];
    const files = createMap({
      'fruits/strawberry.js': ['', 30, 40, 1, '', null],
      'fruits/tomato.js': tomato,
    });

    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {files},
      extensions: ['js'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/strawberry.js': ['', 32, 42, 0, '', null],
        'fruits/tomato.js': tomato,
      }),
    );

    // Make sure it is the *same* unchanged object.
    expect(hasteMap.files.get(normalize('fruits/tomato.js'))).toBe(tomato);

    expect(removedFiles).toEqual(new Map());
  });

  it('processes a file again when its size changed and its mtime did not', async () => {
    nodeCrawl = require('../node').nodeCrawl;

    const files = createMap({
      'fruits/strawberry.js': ['Strawberry', 32, 40, 1, '', null],
      'fruits/tomato.js': ['Tomato', 33, 42, 1, '', null],
    });

    const {hasteMap} = await nodeCrawl({
      data: {files},
      extensions: ['js'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/strawberry.js': ['', 32, 42, 0, '', null],
        'fruits/tomato.js': ['Tomato', 33, 42, 1, '', null],
      }),
    );
  });

  it('returns removed files', async () => {
    nodeCrawl = require('../node').nodeCrawl;

    // In this test sample, previouslyExisted was present before and will not be
    // when crawling this directory.
    const files = createMap({
      'fruits/previouslyExisted.js': ['', 30, 40, 1, '', null],
      'fruits/strawberry.js': ['', 33, 42, 0, '', null],
      'fruits/tomato.js': ['', 32, 42, 0, '', null],
    });

    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {files},
      extensions: ['js'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/strawberry.js': ['', 32, 42, 0, '', null],
        'fruits/tomato.js': ['', 33, 42, 0, '', null],
      }),
    );
    expect(removedFiles).toEqual(
      createMap({
        'fruits/previouslyExisted.js': ['', 30, 40, 1, '', null],
      }),
    );
  });

  it('uses node fs APIs with incompatible find binary', async () => {
    mockResponse = '';
    mockSpawnExit = 1;
    childProcess = require('child_process');

    nodeCrawl = require('../node').nodeCrawl;

    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {
        files: new Map(),
      },
      extensions: ['js'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(childProcess.spawn).toHaveBeenLastCalledWith(
      'find',
      [
        '.',
        ...PRUNE_VCS_DIRECTORIES,
        '-type',
        'f',
        '(',
        '-name',
        '*.ts',
        '-o',
        '-name',
        '*.js',
        ')',
        '-print0',
      ],
      {cwd: expect.any(String), stdio: 'ignore'},
    );
    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/directory/strawberry.js': ['', 33, 42, 0, '', null],
        'fruits/tomato.js': ['', 32, 42, 0, '', null],
      }),
    );
    expect(removedFiles).toEqual(new Map());
  });

  it('uses node fs APIs without find binary', async () => {
    childProcess = require('child_process');
    childProcess.spawn.mockImplementationOnce(() => {
      throw new Error();
    });
    nodeCrawl = require('../node').nodeCrawl;

    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {
        files: new Map(),
      },
      extensions: ['js'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/directory/strawberry.js': ['', 33, 42, 0, '', null],
        'fruits/tomato.js': ['', 32, 42, 0, '', null],
      }),
    );
    expect(removedFiles).toEqual(new Map());
  });

  it('uses node fs APIs if "forceNodeFilesystemAPI" is set to true, regardless of platform', async () => {
    childProcess = require('child_process');
    nodeCrawl = require('../node').nodeCrawl;

    const files = new Map();
    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {files},
      extensions: ['js'],
      forceNodeFilesystemAPI: true,
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(childProcess.spawn).toHaveBeenCalledTimes(0);
    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/directory/strawberry.js': ['', 33, 42, 0, '', null],
        'fruits/tomato.js': ['', 32, 42, 0, '', null],
      }),
    );
    expect(removedFiles).toEqual(new Map());
  });

  it.each([false, true])(
    'prunes node_modules according to retainAllFiles (%s)',
    async retainAllFiles => {
      const fs = require('graceful-fs');
      const path = require('path');
      nodeCrawl = require('../node').nodeCrawl;

      const directories = ['node_modules', 'node_modules-backup', 'pears'].map(
        name => ({
          isDirectory: () => true,
          isFile: () => false,
          isSymbolicLink: () => false,
          name,
        }),
      );
      fs.readdir.mockImplementation((dir, options, callback) => {
        const entries = path.basename(dir) === 'project' ? directories : [];
        process.nextTick(callback, null, entries);
      });

      await nodeCrawl({
        data: {files: new Map()},
        extensions: ['js'],
        forceNodeFilesystemAPI: true,
        ignore: pearMatcher,
        retainAllFiles,
        rootDir,
        roots: [rootDir],
      });

      const reads = fs.readdir.mock.calls.map(([dir]) => path.basename(dir));
      expect(reads).toContain('node_modules-backup');
      expect(reads).toContain('pears');
      expect(reads.includes('node_modules')).toBe(retainAllFiles);
    },
  );

  it('does not read a directory that `ignoreDirectory` rejects', async () => {
    const fs = require('graceful-fs');
    const path = require('path');
    nodeCrawl = require('../node').nodeCrawl;

    const directories = ['apples', 'pears'].map(name => ({
      isDirectory: () => true,
      isFile: () => false,
      isSymbolicLink: () => false,
      name,
    }));
    fs.readdir.mockImplementation((dir, options, callback) => {
      const entries = path.basename(dir) === 'project' ? directories : [];
      process.nextTick(callback, null, entries);
    });

    await nodeCrawl({
      data: {files: new Map()},
      extensions: ['js'],
      forceNodeFilesystemAPI: true,
      ignore: pearMatcher,
      ignoreDirectory: directoryPath =>
        directoryPath.endsWith(`pears${path.sep}`),
      rootDir,
      roots: [rootDir],
    });

    const reads = fs.readdir.mock.calls.map(([dir]) => path.basename(dir));
    expect(reads).toContain('apples');
    expect(reads).not.toContain('pears');
  });

  it('completes with empty roots', async () => {
    nodeCrawl = require('../node').nodeCrawl;

    const files = new Map();
    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {files},
      extensions: ['js'],
      forceNodeFilesystemAPI: true,
      ignore: pearMatcher,
      rootDir,
      roots: [],
    });

    expect(hasteMap.files).toEqual(new Map());
    expect(removedFiles).toEqual(new Map());
  });

  it('completes with fs.readdir throwing an error', async () => {
    nodeCrawl = require('../node').nodeCrawl;

    const files = new Map();
    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {files},
      extensions: ['js'],
      forceNodeFilesystemAPI: true,
      ignore: pearMatcher,
      rootDir,
      roots: ['/error'],
    });

    expect(hasteMap.files).toEqual(new Map());
    expect(removedFiles).toEqual(new Map());
  });

  it('deduplicates results when roots overlap', async () => {
    nodeCrawl = require('../node').nodeCrawl;

    const {hasteMap} = await nodeCrawl({
      data: {files: new Map()},
      extensions: ['js'],
      forceNodeFilesystemAPI: true,
      ignore: pearMatcher,
      rootDir,
      // /project/fruits/directory is a subdirectory of /project/fruits, so
      // strawberry.js is reachable from both roots.
      roots: ['/project/fruits', '/project/fruits/directory'],
    });

    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/directory/strawberry.js': expect.any(Array),
        'fruits/tomato.js': expect.any(Array),
      }),
    );
  });

  it('passes symlink args to find when enableSymlinks is true', async () => {
    childProcess = require('child_process');
    nodeCrawl = require('../node').nodeCrawl;

    await nodeCrawl({
      data: {files: new Map()},
      enableSymlinks: true,
      extensions: ['js'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(childProcess.spawn).toHaveBeenLastCalledWith(
      'find',
      [
        '/project/fruits',
        ...PRUNE_IGNORED_DIRECTORIES,
        '(',
        '-type',
        'f',
        '-o',
        '-type',
        'l',
        ')',
        '(',
        '-name',
        '*.js',
        ')',
        '-print0',
      ],
      FIND_OPTIONS,
    );
  });

  it('lets find descend into node_modules when all files are retained', async () => {
    childProcess = require('child_process');
    nodeCrawl = require('../node').nodeCrawl;

    await nodeCrawl({
      data: {files: new Map()},
      extensions: ['js'],
      ignore: pearMatcher,
      retainAllFiles: true,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(childProcess.spawn).toHaveBeenLastCalledWith(
      'find',
      [
        '/project/fruits',
        ...PRUNE_VCS_DIRECTORIES,
        '-type',
        'f',
        '(',
        '-name',
        '*.js',
        ')',
        '-print0',
      ],
      FIND_OPTIONS,
    );
  });

  it('rejects when find fails to start', async () => {
    childProcess = require('child_process');
    nodeCrawl = require('../node').nodeCrawl;

    const probe = childProcess.spawn.getMockImplementation();
    childProcess.spawn
      .mockImplementationOnce(probe)
      .mockImplementationOnce(() => ({
        on(event, callback) {
          if (event === 'error') {
            callback(new Error('spawn find EAGAIN'));
          }
        },
        stdout: {on() {}, setEncoding() {}},
      }));

    await expect(
      nodeCrawl({
        data: {files: new Map()},
        extensions: ['js'],
        ignore: pearMatcher,
        rootDir,
        roots: ['/project/fruits'],
      }),
    ).rejects.toThrow('spawn find EAGAIN');
  });

  it('checks the find binary once for several crawls', async () => {
    childProcess = require('child_process');
    nodeCrawl = require('../node').nodeCrawl;
    childProcess.spawn.mockClear();

    const options = {
      extensions: ['js'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    };
    await nodeCrawl({...options, data: {files: new Map()}});
    await nodeCrawl({...options, data: {files: new Map()}});

    const probes = childProcess.spawn.mock.calls.filter(
      ([, args]) => args[0] === '.',
    );
    expect(probes).toHaveLength(1);
  });

  it('handles empty results from find after filtering', async () => {
    nodeCrawl = require('../node').nodeCrawl;
    // All paths match the ignore pattern, so the filtered list is empty.
    mockResponse = '/project/fruits/pear.js';

    const {hasteMap} = await nodeCrawl({
      data: {files: new Map()},
      extensions: ['js'],
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(hasteMap.files).toEqual(new Map());
  });

  it('avoids calling lstat for directories and symlinks', async () => {
    nodeCrawl = require('../node').nodeCrawl;
    const fs = require('graceful-fs');

    const files = new Map();
    const {hasteMap, removedFiles} = await nodeCrawl({
      data: {files},
      extensions: ['js'],
      forceNodeFilesystemAPI: true,
      ignore: pearMatcher,
      rootDir,
      roots: ['/project/fruits'],
    });

    expect(hasteMap.files).toEqual(
      createMap({
        'fruits/directory/strawberry.js': ['', 33, 42, 0, '', null],
        'fruits/tomato.js': ['', 32, 42, 0, '', null],
      }),
    );
    expect(removedFiles).toEqual(new Map());
    // once for /project/fruits, once for /project/fruits/directory
    expect(fs.readdir).toHaveBeenCalledTimes(2);
    // once for strawberry.js, once for tomato.js
    expect(fs.lstat).toHaveBeenCalledTimes(2);
  });
});
