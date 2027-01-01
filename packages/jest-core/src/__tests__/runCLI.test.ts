/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as fs from 'graceful-fs';
import {tmpdir} from 'node:os';
import * as path from 'node:path';
import exit from 'exit-x';
import type {Config} from '@jest/types';
import Runtime from 'jest-runtime';
import {runCLI} from '../cli';
import getChangedFilesPromise from '../getChangedFilesPromise';
import handleDeprecationWarnings from '../lib/handleDeprecationWarnings';
import watch from '../watch';

jest.mock('exit-x');
jest.mock('../getChangedFilesPromise');
jest.mock('../lib/handleDeprecationWarnings');
jest.mock('../watch');

describe('runCLI with several projects', () => {
  let directory: string;
  let log: jest.Spied<typeof console.log>;
  let createHasteMap: jest.Spied<typeof Runtime.createHasteMap>;

  beforeEach(() => {
    directory = fs.realpathSync.native(
      fs.mkdtempSync(path.join(tmpdir(), 'jest-projects-')),
    );
    for (const name of ['a.one.js', 'b.two.js', 'sub/c.two.js']) {
      const file = path.join(directory, name);
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file, "test('passes', () => {});");
    }
    log = jest.spyOn(console, 'log').mockImplementation(() => {});
    createHasteMap = jest.spyOn(Runtime, 'createHasteMap');
  });

  afterEach(() => {
    log.mockRestore();
    createHasteMap.mockRestore();
    fs.rmSync(directory, {force: true, recursive: true});
  });

  // Lists the tests that each project finds, without running them.
  async function listTests(
    projects: Array<Config.InitialProjectOptions>,
  ): Promise<Array<string>> {
    const config = {
      cacheDirectory: path.join(directory, 'cache'),
      projects: projects.map(project => ({
        cacheDirectory: path.join(directory, 'cache'),
        rootDir: directory,
        ...project,
      })),
      rootDir: directory,
    };
    await runCLI(
      {
        $0: '',
        _: [],
        config: JSON.stringify(config),
        listTests: true,
        maxWorkers: 4,
        watchman: false,
      },
      [directory],
    );
    return String(log.mock.calls[0][0])
      .split('\n')
      .map(file => path.relative(directory, file).replaceAll(path.sep, '/'))
      .sort();
  }

  it('builds one haste map for projects that need the same one', async () => {
    await expect(
      listTests([
        {displayName: 'one', testMatch: ['**/*.one.js']},
        {displayName: 'two', testMatch: ['**/*.two.js']},
      ]),
    ).resolves.toEqual(['a.one.js', 'b.two.js', 'sub/c.two.js']);

    expect(createHasteMap).toHaveBeenCalledTimes(1);
    expect(createHasteMap.mock.calls[0][1]?.maxWorkers).toBe(4);
  });

  it('builds separate haste maps for projects with different files', async () => {
    await expect(
      listTests([
        {displayName: 'one', testMatch: ['**/*.one.js']},
        {
          displayName: 'two',
          roots: ['<rootDir>/sub'],
          testMatch: ['**/*.two.js'],
        },
      ]),
    ).resolves.toEqual(['a.one.js', 'sub/c.two.js']);

    expect(createHasteMap).toHaveBeenCalledTimes(2);
    expect(createHasteMap.mock.calls[0][1]?.maxWorkers).toBe(2);
  });

  it('builds a custom haste map for every project', async () => {
    const hasteMapModulePath = path.join(directory, 'hasteMap.js');
    fs.writeFileSync(
      hasteMapModulePath,
      `const {default: HasteMap} = require(${JSON.stringify(
        require.resolve('jest-haste-map'),
      )});
      module.exports = class {
        constructor({hasteMapModulePath, ...options}) {
          this.hasteMap = HasteMap.create(options);
        }
        async build() {
          return (await this.hasteMap).build();
        }
      };
      module.exports.getCacheFilePath = HasteMap.getCacheFilePath;
      module.exports.getModuleMapFromJSON = HasteMap.getModuleMapFromJSON;`,
    );
    const project = {haste: {hasteMapModulePath}, id: 'same'};

    await expect(
      listTests([
        {...project, displayName: 'one', testMatch: ['**/*.one.js']},
        {...project, displayName: 'two', testMatch: ['**/*.two.js']},
      ]),
    ).resolves.toEqual(['a.one.js', 'b.two.js', 'sub/c.two.js']);

    expect(createHasteMap).toHaveBeenCalledTimes(2);
    const [one, two] = await Promise.all(
      createHasteMap.mock.results.map(({value}) => value),
    );
    expect(one).not.toBe(two);
  });

  it('builds separate haste maps when only one project uses the cache', async () => {
    await listTests([
      {cache: false, displayName: 'one', testMatch: ['**/*.one.js']},
      {cache: true, displayName: 'two', testMatch: ['**/*.two.js']},
    ]);

    expect(
      createHasteMap.mock.calls.map(([, options]) => options?.resetCache),
    ).toEqual([true, false]);
  });
});

describe('runCLI in watch mode', () => {
  let directory: string;
  let log: jest.Spied<typeof console.log>;
  let createHasteMap: jest.Spied<typeof Runtime.createHasteMap>;

  beforeEach(() => {
    directory = fs.realpathSync.native(
      fs.mkdtempSync(path.join(tmpdir(), 'jest-watch-option-')),
    );
    log = jest.spyOn(console, 'log').mockImplementation(() => {});
    createHasteMap = jest.spyOn(Runtime, 'createHasteMap');
  });

  afterEach(async () => {
    log.mockRestore();
    for (const {value} of createHasteMap.mock.results) {
      await (await value).end();
    }
    createHasteMap.mockRestore();
    fs.rmSync(directory, {force: true, recursive: true});
  });

  it.each(['watch', 'watchAll'])(
    'keeps running when the config file sets `%s`',
    async option => {
      const watchStarted = new Promise<void>(resolve => {
        jest.mocked(watch).mockImplementationOnce(async () => resolve());
      });
      const configFile = path.join(directory, 'jest.config.json');
      fs.writeFileSync(
        configFile,
        JSON.stringify({
          cacheDirectory: path.join(directory, 'cache'),
          [option]: true,
        }),
      );

      const run = runCLI({$0: '', _: [], config: configFile, watchman: false}, [
        directory,
      ]).then(() => 'finished');
      // `runCLI` settles in microtasks once `watch` returns, before this does.
      const stillRunning = watchStarted.then(
        () =>
          new Promise<string>(resolve => {
            setImmediate(() => resolve('still running'));
          }),
      );

      await expect(Promise.race([run, stillRunning])).resolves.toBe(
        'still running',
      );
    },
  );

  it('returns the results when `--watchAll=false` turns off `--watch`', async () => {
    const {results} = await runCLI(
      {
        $0: '',
        _: [],
        config: JSON.stringify({
          cacheDirectory: path.join(directory, 'cache'),
          rootDir: directory,
        }),
        passWithNoTests: true,
        reporters: [],
        watch: true,
        watchAll: false,
        watchman: false,
      },
      [directory],
    );

    expect(results.success).toBe(true);
  });

  describe('with deprecation warnings', () => {
    let warn: jest.Spied<typeof console.warn>;

    beforeEach(() => {
      jest.mocked(exit).mockReset();
      jest.mocked(watch).mockClear();
      warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      warn.mockRestore();
    });

    const mockExit = () =>
      new Promise<number>(resolve => {
        jest.mocked(exit).mockImplementationOnce(resolve);
      });

    const runWithDeprecatedOption = () =>
      runCLI(
        {
          $0: '',
          _: [],
          config: JSON.stringify({
            browser: false,
            cacheDirectory: path.join(directory, 'cache'),
            rootDir: directory,
          }),
          watch: true,
          watchman: false,
        },
        [directory],
      );

    it('rejects when watch mode fails to start after the prompt', async () => {
      const error = new Error('watch plugin conflict');
      const exited = mockExit();
      jest.mocked(handleDeprecationWarnings).mockResolvedValueOnce(true);
      jest.mocked(watch).mockRejectedValueOnce(error);

      await expect(
        Promise.race([runWithDeprecatedOption(), exited]),
      ).rejects.toBe(error);
    });

    it('rejects when the prompt fails', async () => {
      const error = new Error('setRawMode EIO');
      const exited = mockExit();
      jest.mocked(handleDeprecationWarnings).mockRejectedValueOnce(error);

      await expect(
        Promise.race([runWithDeprecatedOption(), exited]),
      ).rejects.toBe(error);
    });

    it('exits without starting watch mode when the user declines', async () => {
      jest.mocked(handleDeprecationWarnings).mockResolvedValueOnce(false);
      const exited = mockExit();

      void runWithDeprecatedOption();

      await expect(exited).resolves.toBe(0);
      await new Promise(resolve => {
        setImmediate(resolve);
      });
      expect(watch).toHaveBeenCalledTimes(0);
    });
  });
});

test('runCLI writes the JSON results to `outputFile`', async () => {
  const directory = fs.realpathSync.native(
    fs.mkdtempSync(path.join(tmpdir(), 'jest-run-cli-json-')),
  );
  const outputFile = path.join(directory, 'results.json');
  const stderrWrite = jest.spyOn(process.stderr, 'write').mockReturnValue(true);

  try {
    await runCLI(
      {
        $0: '',
        _: [],
        config: JSON.stringify({
          cacheDirectory: path.join(directory, 'cache'),
          rootDir: directory,
        }),
        json: true,
        outputFile,
        passWithNoTests: true,
        reporters: [],
        watchman: false,
      },
      [directory],
    );

    expect(JSON.parse(fs.readFileSync(outputFile, 'utf8'))).toMatchObject({
      numTotalTests: 0,
      success: true,
    });
  } finally {
    stderrWrite.mockRestore();
    fs.rmSync(directory, {force: true, recursive: true});
  }
});

test('runCLI exits for a failed VCS command before the haste map is built', async () => {
  const exited = Promise.withResolvers<unknown>();
  const consoleError = jest
    .spyOn(console, 'error')
    .mockImplementation(() => {});
  const processExit = jest
    .spyOn(process, 'exit')
    .mockImplementation((code => exited.resolve(code)) as typeof process.exit);
  const createHasteMap = jest
    .spyOn(Runtime, 'createHasteMap')
    .mockReturnValue(Promise.withResolvers<never>().promise);
  jest
    .mocked(getChangedFilesPromise)
    .mockReturnValueOnce(
      Promise.resolve({kind: 'changed-files-failed', message: 'bad revision'}),
    );

  try {
    void runCLI({$0: '', _: [], config: '{}'}, [__dirname]);

    await expect(exited.promise).resolves.toBe(1);
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('bad revision'),
    );
  } finally {
    consoleError.mockRestore();
    processExit.mockRestore();
    createHasteMap.mockRestore();
  }
});

test('runCLI removes unused caches and keeps those of the run', async () => {
  const directory = fs.realpathSync.native(
    fs.mkdtempSync(path.join(tmpdir(), 'jest-run-cli-cache-')),
  );
  const rootDir = path.join(directory, 'root');
  const cacheDirectory = path.join(directory, 'cache');
  fs.mkdirSync(rootDir);
  fs.writeFileSync(
    path.join(rootDir, 'a.test.js'),
    "test('passes', () => {});",
  );
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  const listTests = () =>
    runCLI(
      {
        $0: '',
        _: [],
        config: JSON.stringify({cacheDirectory, rootDir}),
        listTests: true,
        watchman: false,
      },
      [rootDir],
    );

  try {
    await listTests();
    const hash = 'a'.repeat(32);
    const unused = `haste-map-${hash}-${hash}-${hash}`;
    fs.writeFileSync(path.join(cacheDirectory, unused), '');
    fs.rmSync(path.join(cacheDirectory, 'jest-cache-last-pruned'));
    const used = fs.readdirSync(cacheDirectory).find(name => name !== unused);
    const lastYear = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    for (const name of [used, unused]) {
      fs.utimesSync(path.join(cacheDirectory, name), lastYear, lastYear);
    }

    await listTests();

    expect(fs.readdirSync(cacheDirectory).sort()).toEqual(
      [used, 'jest-cache-last-pruned'].sort(),
    );
  } finally {
    log.mockRestore();
    fs.rmSync(directory, {force: true, recursive: true});
  }
});
