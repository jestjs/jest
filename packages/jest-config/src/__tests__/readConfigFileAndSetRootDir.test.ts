/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from 'path';
import * as fs from 'graceful-fs';
import {requireOrImportModule} from 'jest-util';
import readConfigFileAndSetRootDir from '../readConfigFileAndSetRootDir';

jest.mock('graceful-fs').mock('jest-util', () => ({
  isError: jest.requireActual<typeof import('jest-util')>('jest-util').isError,
  requireOrImportModule: jest.fn(),
}));

describe('readConfigFileAndSetRootDir', () => {
  describe('JavaScript file', () => {
    test('reads config and sets `rootDir`', async () => {
      jest.mocked(requireOrImportModule).mockResolvedValueOnce({notify: true});

      const rootDir = path.resolve('some', 'path', 'to');
      const {config} = await readConfigFileAndSetRootDir(
        path.join(rootDir, 'jest.config.js'),
      );

      expect(config).toEqual({notify: true, rootDir});
    });

    test('handles exported function', async () => {
      jest
        .mocked(requireOrImportModule)
        .mockResolvedValueOnce(() => ({bail: 1}));

      const rootDir = path.resolve('some', 'path', 'to');
      const {config} = await readConfigFileAndSetRootDir(
        path.join(rootDir, 'jest.config.js'),
      );

      expect(config).toEqual({bail: 1, rootDir});
    });

    test('handles exported async function', async () => {
      jest
        .mocked(requireOrImportModule)
        .mockResolvedValueOnce(async () => ({testTimeout: 10_000}));

      const rootDir = path.resolve('some', 'path', 'to');
      const {config} = await readConfigFileAndSetRootDir(
        path.join(rootDir, 'jest.config.js'),
      );

      expect(config).toEqual({rootDir, testTimeout: 10_000});
    });
  });

  describe('JSON file', () => {
    test('reads config and sets `rootDir`', async () => {
      jest.mocked(fs.readFileSync).mockReturnValueOnce('{ "verbose": true }');

      const rootDir = path.resolve('some', 'path', 'to');
      const {config} = await readConfigFileAndSetRootDir(
        path.join(rootDir, 'jest.config.json'),
      );

      expect(config).toEqual({rootDir, verbose: true});
    });

    test('supports comments in JSON', async () => {
      jest
        .mocked(fs.readFileSync)
        .mockReturnValueOnce('{ // test comment\n "bail": true }');

      const rootDir = path.resolve('some', 'path', 'to');
      const {config} = await readConfigFileAndSetRootDir(
        path.join(rootDir, 'jest.config.json'),
      );

      expect(config).toEqual({bail: true, rootDir});
    });

    test('names the file and the position if the JSON is invalid', async () => {
      jest
        .mocked(fs.readFileSync)
        .mockReturnValueOnce('{\n  // test comment\n  "bail": true,\n}');
      const configPath = path.resolve('some', 'jest.config.json');

      const error = await readConfigFileAndSetRootDir(configPath).catch(
        error => error,
      );

      expect(error.message).toBe(
        `Jest: Failed to parse the JSON config file ${configPath}\n` +
          `  ${error.cause}`,
      );
      expect(error.cause).toBeInstanceOf(SyntaxError);
      expect(error.message).toContain('(line 4 column 1)');
    });
  });

  describe('package.json file', () => {
    test('reads config from "jest" key and sets `rootDir`', async () => {
      jest
        .mocked(fs.readFileSync)
        .mockReturnValueOnce('{ "jest": { "coverage": true } }');

      const rootDir = path.resolve('some', 'path', 'to');
      const {config} = await readConfigFileAndSetRootDir(
        path.join(rootDir, 'package.json'),
      );

      expect(config).toEqual({coverage: true, rootDir});
    });

    test('sets rootDir if "jest" is absent', async () => {
      jest.mocked(fs.readFileSync).mockReturnValueOnce('{ "name": "test" }');

      const rootDir = path.resolve('some', 'path', 'to');
      const {config} = await readConfigFileAndSetRootDir(
        path.join(rootDir, 'package.json'),
      );

      expect(config).toEqual({rootDir});
    });
  });

  describe('sets `rootDir`', () => {
    test('handles frozen config object', async () => {
      jest
        .mocked(requireOrImportModule)
        .mockResolvedValueOnce(Object.freeze({preset: 'some-preset'}));

      const rootDir = path.resolve('some', 'path', 'to');
      const {config} = await readConfigFileAndSetRootDir(
        path.join(rootDir, 'jest.config.js'),
      );

      expect(config).toEqual({preset: 'some-preset', rootDir});
    });

    test('keeps the path if it is absolute', async () => {
      const rootDir = path.resolve('some', 'path', 'to');
      jest.mocked(requireOrImportModule).mockResolvedValueOnce({
        rootDir,
        testEnvironment: 'node',
      });

      const {config} = await readConfigFileAndSetRootDir(
        path.join(path.resolve('other', 'path', 'to'), 'jest.config.js'),
      );

      expect(config).toEqual({rootDir, testEnvironment: 'node'});
    });

    test('resolves the path relative to dirname of the config file', async () => {
      jest.mocked(requireOrImportModule).mockResolvedValueOnce({
        restoreMocks: true,
        rootDir: path.join('path', 'to'),
      });

      const {config} = await readConfigFileAndSetRootDir(
        path.join(path.resolve('some'), 'jest.config.js'),
      );

      expect(config).toEqual({
        restoreMocks: true,
        rootDir: path.resolve('some', 'path', 'to'),
      });
    });

    test('resolves relative path when the read config object if frozen', async () => {
      jest.mocked(requireOrImportModule).mockResolvedValueOnce(
        Object.freeze({
          resetModules: true,
          rootDir: path.join('path', 'to'),
        }),
      );

      const {config} = await readConfigFileAndSetRootDir(
        path.join(path.resolve('some'), 'jest.config.js'),
      );

      expect(config).toEqual({
        resetModules: true,
        rootDir: path.resolve('some', 'path', 'to'),
      });
    });
  });
});

describe('TypeScript file', () => {
  const rootDir = path.resolve('some', 'path', 'to');
  // Any file that exists: `requireOrImportModule` is mocked.
  const loaderPath = __filename;
  const readConfig = async (configPath: string) => {
    const {config} = await readConfigFileAndSetRootDir(configPath);
    return config;
  };
  const readWithLoader = (pragmas: string) => {
    jest.mocked(fs.readFileSync).mockReturnValue(`/**\n${pragmas}\n */`);
    return readConfig(path.join(rootDir, 'jest.config.ts'));
  };

  beforeEach(() => {
    jest.mocked(requireOrImportModule).mockReset();
  });

  test.each(['ts', 'cts', 'mts'])(
    'lets Node load a .%s config without a loader',
    async extension => {
      const configPath = path.join(rootDir, `jest.config.${extension}`);
      jest.mocked(fs.readFileSync).mockReturnValue('');
      jest.mocked(requireOrImportModule).mockResolvedValueOnce({notify: true});

      await expect(readConfig(configPath)).resolves.toEqual({
        notify: true,
        rootDir,
      });
      expect(jest.mocked(requireOrImportModule).mock.calls).toEqual([
        [configPath],
      ]);
    },
  );

  test('says what to do if Node cannot load the config', async () => {
    jest.mocked(fs.readFileSync).mockReturnValue('');
    jest
      .mocked(requireOrImportModule)
      .mockRejectedValueOnce(new SyntaxError('Unexpected token'));

    await expect(
      readConfigFileAndSetRootDir(path.join(rootDir, 'jest.config.ts')),
    ).rejects.toThrow(
      /SyntaxError: Unexpected token\n\n.*see https:\/\/jestjs\.io/,
    );
    expect(requireOrImportModule).toHaveBeenCalledTimes(1);
  });

  test('loads the config only with the loader in the docblock', async () => {
    const loader = jest.fn(async (_configPath: string, _options: object) => ({
      testTimeout: 1000,
    }));
    jest.mocked(requireOrImportModule).mockResolvedValueOnce(loader);

    await expect(
      readWithLoader(` * @jest-config-loader ${loaderPath}`),
    ).resolves.toEqual({rootDir, testTimeout: 1000});
    expect(jest.mocked(requireOrImportModule).mock.calls).toEqual([
      [loaderPath],
    ]);
    expect(loader).toHaveBeenCalledWith(
      path.join(rootDir, 'jest.config.ts'),
      {},
    );
  });

  test('calls a config function that the loader returns', async () => {
    jest
      .mocked(requireOrImportModule)
      .mockResolvedValueOnce(() => async () => ({testTimeout: 1000}));

    await expect(
      readWithLoader(` * @jest-config-loader ${loaderPath}`),
    ).resolves.toEqual({rootDir, testTimeout: 1000});
  });

  test('calls a config function that the loader returns only once', async () => {
    const config = jest.fn(() => () => ({testTimeout: 1000}));
    jest.mocked(requireOrImportModule).mockResolvedValueOnce(() => config);

    await expect(
      readWithLoader(` * @jest-config-loader ${loaderPath}`),
    ).rejects.toThrow(/did not return a config object/);
    expect(config).toHaveBeenCalledTimes(1);
  });

  test('passes the options in the docblock to the loader', async () => {
    const loader = jest.fn((_configPath: string, _options: object) => ({}));
    jest.mocked(requireOrImportModule).mockResolvedValueOnce(loader);

    await readWithLoader(
      ` * @jest-config-loader ${loaderPath}\n * @jest-config-loader-options {"fast": true}`,
    );
    expect(loader).toHaveBeenCalledWith(expect.any(String), {fast: true});
  });

  test('throws if the loader does not export a function', async () => {
    jest.mocked(requireOrImportModule).mockResolvedValueOnce({});

    await expect(
      readWithLoader(` * @jest-config-loader ${loaderPath}`),
    ).rejects.toThrow(/must export a function that returns the config/);
  });

  describe.each([
    [
      'the loader',
      (value: unknown) => async () => value,
      `The config loader '${loaderPath}' did not return a config object for ${path.join(rootDir, 'jest.config.ts')}.`,
    ],
    [
      'the config function',
      (value: unknown) => () => async () => value,
      `The function that ${path.join(rootDir, 'jest.config.ts')} exports did not return a config object.`,
    ],
  ])('throws if %s returns', (_, getLoader, message) => {
    test.each([undefined, null, true, 'config', [[{testTimeout: 1000}]]])(
      '%j',
      async value => {
        jest
          .mocked(requireOrImportModule)
          .mockResolvedValueOnce(getLoader(value));

        await expect(
          readWithLoader(` * @jest-config-loader ${loaderPath}`),
        ).rejects.toThrow(`Jest: ${message}`);
      },
    );
  });

  test('throws if the docblock names two loaders', async () => {
    await expect(
      readWithLoader(' * @jest-config-loader one\n * @jest-config-loader two'),
    ).rejects.toThrow('You can only define a single loader');
  });

  test('throws if the loader is not installed', async () => {
    await expect(
      readWithLoader(' * @jest-config-loader missing-loader'),
    ).rejects.toThrow(
      /^Jest: Could not find the config loader 'missing-loader' of .*jest\.config\.ts\. Make sure it is installed\.\n {2}Error: Cannot (?:find|resolve) module 'missing-loader'[^\n]*$/,
    );
  });

  test('shows why the loader could not be loaded', async () => {
    const cause = new Error("Cannot find module 'tsx'");
    jest.mocked(requireOrImportModule).mockRejectedValueOnce(cause);

    const error: Error = await readWithLoader(
      ` * @jest-config-loader ${loaderPath}`,
    ).catch(error => error);

    expect(error.message).toMatch(
      /^Jest: Could not load the config loader '.*' of .*jest\.config\.ts\nError: Cannot find module 'tsx'\n\s+at /,
    );
    expect(error.cause).toBe(cause);
  });

  test.each([
    [
      'an error',
      new Error('from the loader'),
      /\nError: from the loader\n\s+at /,
    ],
    ['something else', 'from the loader', /\nfrom the loader$/],
    ['nothing', undefined, /\nundefined$/],
  ])(
    'shows where the loader failed if it throws %s',
    async (_, thrown, message) => {
      jest.mocked(requireOrImportModule).mockResolvedValueOnce(() => {
        throw thrown;
      });

      const error: Error = await readWithLoader(
        ` * @jest-config-loader ${loaderPath}`,
      ).catch(error => error);

      expect(error.message).toMatch(
        /^Jest: The config loader '.*' failed to load .*jest\.config\.ts\n/,
      );
      expect(error.message).toMatch(message);
      expect(error.cause).toBe(thrown);
    },
  );

  test.each([
    [
      'ESM',
      async () => ({
        default: {testTimeout: 1000},
        [Symbol.toStringTag]: 'Module',
      }),
    ],
    [
      'transpiled',
      async () => ({__esModule: true, default: {testTimeout: 1000}}),
    ],
    [
      'imported transpiled',
      async () => ({
        default: {__esModule: true, default: {testTimeout: 1000}},
        [Symbol.toStringTag]: 'Module',
      }),
    ],
  ])(
    'uses the default export if the loader returns the %s module',
    async (_, load) => {
      jest.mocked(requireOrImportModule).mockResolvedValueOnce(load);

      await expect(
        readWithLoader(` * @jest-config-loader ${loaderPath}`),
      ).resolves.toEqual({rootDir, testTimeout: 1000});
    },
  );

  test('throws if the module that the loader returns has no default export', async () => {
    jest
      .mocked(requireOrImportModule)
      .mockResolvedValueOnce(() => ({__esModule: true, testTimeout: 1000}));

    await expect(
      readWithLoader(` * @jest-config-loader ${loaderPath}`),
    ).rejects.toThrow(/did not return a config/);
  });

  test('throws if the options are not JSON', async () => {
    await expect(
      readWithLoader(
        ` * @jest-config-loader ${loaderPath}\n * @jest-config-loader-options {fast: true}`,
      ),
    ).rejects.toThrow(
      /^Jest: `@jest-config-loader-options` in .*jest\.config\.ts must be JSON\.\n {2}SyntaxError: /,
    );
    expect(requireOrImportModule).not.toHaveBeenCalled();
  });

  test.each(['null', 'true', '1', '"fast"', '["fast"]'])(
    'throws if the options are %s instead of an object',
    async options => {
      await expect(
        readWithLoader(
          ` * @jest-config-loader ${loaderPath}\n * @jest-config-loader-options ${options}`,
        ),
      ).rejects.toThrow(
        `jest.config.ts must be a JSON object, got: ${options}`,
      );
      expect(requireOrImportModule).not.toHaveBeenCalled();
    },
  );

  test('throws if there are options but no loader', async () => {
    await expect(
      readWithLoader(' * @jest-config-loader-options {"fast": true}'),
    ).rejects.toThrow(
      /has `@jest-config-loader-options`, but no `@jest-config-loader`/,
    );
    expect(requireOrImportModule).not.toHaveBeenCalled();
  });
});
