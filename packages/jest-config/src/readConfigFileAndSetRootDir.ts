/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as fs from 'graceful-fs';
import stripJsonComments from 'strip-json-comments';
import type {Config} from '@jest/types';
import {extract, parse} from 'jest-docblock';
import {isError, requireOrImportModule} from 'jest-util';
import {
  JEST_CONFIG_EXT_CTS,
  JEST_CONFIG_EXT_JSON,
  JEST_CONFIG_EXT_MTS,
  JEST_CONFIG_EXT_TS,
  PACKAGE_JSON,
} from './constants';

type ConfigFromLoader =
  | Config.InitialOptions
  | (() => Config.InitialOptions | Promise<Config.InitialOptions>);

/**
 * The default export of a file or package that `@jest-config-loader` names.
 */
export type ConfigLoader = (
  configPath: string,
  options: Record<string, unknown>,
) => ConfigFromLoader | Promise<ConfigFromLoader>;

const LOADER_DOCS = '  See https://jestjs.io/docs/configuration#config-loaders';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// The CLI doesn't print the `cause`, so the message has the stack.
const formatError = (error: unknown) =>
  (isError(error) && error.stack) || String(error);

// A loader can return what `require` or `import` gave it.
const getDefaultExport = (config: any) =>
  config?.__esModule || config?.[Symbol.toStringTag] === 'Module'
    ? config.default
    : config;

function parseJsonConfig(fileContent: string, configPath: string) {
  try {
    return JSON.parse(stripJsonComments(fileContent));
  } catch (error) {
    throw new Error(
      `Jest: Failed to parse the JSON config file ${configPath}\n  ${error}`,
      {cause: error},
    );
  }
}

// Read the configuration and set its `rootDir`
// 1. If it's a `package.json` file, we look into its "jest" property
// 2. If it's a `jest.config.ts`/`jest.config.cts`/`jest.config.mts` file,
//    Node loads it, or the loader that its docblock names.
// 3. For any other file, we just require it. If we receive an 'ERR_REQUIRE_ESM'
//    from node, perform a dynamic import instead.
export default async function readConfigFileAndSetRootDir(
  configPath: string,
): Promise<{
  config: Config.InitialOptions;
  /** The options without the `rootDir` that `config` gets. */
  writtenOptions: Config.InitialOptions;
}> {
  const isTS =
    configPath.endsWith(JEST_CONFIG_EXT_TS) ||
    configPath.endsWith(JEST_CONFIG_EXT_MTS) ||
    configPath.endsWith(JEST_CONFIG_EXT_CTS);
  const isJSON = configPath.endsWith(JEST_CONFIG_EXT_JSON);
  let configObject;

  if (isTS) {
    configObject = await loadTSConfigFile(configPath);
  } else if (isJSON) {
    const fileContent = fs.readFileSync(configPath, 'utf8');
    configObject = parseJsonConfig(fileContent, configPath);
  } else {
    configObject = await requireOrImportModule<any>(configPath);
  }

  if (configPath.endsWith(PACKAGE_JSON)) {
    // Event if there's no "jest" property in package.json we will still use
    // an empty object.
    configObject = configObject.jest || {};
  }

  if (typeof configObject === 'function') {
    configObject = await configObject();
  }

  return {
    config: setRootDir(configObject, configPath),
    writtenOptions: configObject,
  };
}

function setRootDir(
  configObject: Config.InitialOptions,
  configPath: string,
): Config.InitialOptions {
  if (configObject.rootDir) {
    // We don't touch it if it has an absolute path specified
    if (!path.isAbsolute(configObject.rootDir)) {
      // otherwise, we'll resolve it relative to the file's __dirname
      configObject = {
        ...configObject,
        rootDir: path.resolve(path.dirname(configPath), configObject.rootDir),
      };
    }
  } else {
    // If rootDir is not there, we'll set it to this file's __dirname
    configObject = {
      ...configObject,
      rootDir: path.dirname(configPath),
    };
  }

  return configObject;
}

async function loadTSConfigFile(configPath: string): Promise<any> {
  const {
    'jest-config-loader': loaderName,
    'jest-config-loader-options': loaderOptions,
  } = parse(extract(fs.readFileSync(configPath, 'utf8')));

  if (loaderName) {
    return loadWithConfigLoader(configPath, loaderName, loaderOptions);
  }

  if (loaderOptions !== undefined) {
    throw new Error(
      `Jest: ${configPath} has \`@jest-config-loader-options\`, but no \`@jest-config-loader\`.\n${LOADER_DOCS}`,
    );
  }

  try {
    return await requireOrImportModule<any>(configPath);
  } catch (error) {
    throw new Error(
      `Jest: Failed to parse the TypeScript config file ${configPath}\n` +
        `  ${error}\n\n` +
        '  If Node.js cannot run this file, see https://jestjs.io/docs/configuration#typescript-config-files',
      {cause: error},
    );
  }
}

async function loadWithConfigLoader(
  configPath: string,
  loaderName: string | Array<string>,
  loaderOptions: string | Array<string> | undefined,
): Promise<any> {
  if (Array.isArray(loaderName)) {
    throw new TypeError(
      `Jest: You can only define a single loader through docblocks, got "${loaderName.join(
        ', ',
      )}"`,
    );
  }

  const options = parseLoaderOptions(configPath, loaderOptions);
  const loaderPath = resolveLoader(configPath, loaderName);
  let loader: ConfigLoader;
  try {
    loader = await requireOrImportModule<ConfigLoader>(loaderPath);
  } catch (error) {
    throw new Error(
      `Jest: Could not load the config loader '${loaderName}' of ${configPath}\n${formatError(error)}`,
      {cause: error},
    );
  }

  if (typeof loader !== 'function') {
    throw new TypeError(
      `Jest: The config loader '${loaderName}' must export a function that returns the config as its default export.\n${LOADER_DOCS}`,
    );
  }

  let config: any;
  try {
    config = await loader(configPath, options);
  } catch (error) {
    throw new Error(
      `Jest: The config loader '${loaderName}' failed to load ${configPath}\n${formatError(error)}`,
      {cause: error},
    );
  }

  // Twice, since `import()` of a transpiled CommonJS file has the exports of the
  // file as its default export.
  config = getDefaultExport(getDefaultExport(config));

  if (typeof config === 'function') {
    config = await config();
    if (!isObject(config)) {
      throw new TypeError(
        `Jest: The function that ${configPath} exports did not return a config object.`,
      );
    }
  }

  if (!isObject(config)) {
    throw new TypeError(
      `Jest: The config loader '${loaderName}' did not return a config object for ${configPath}.\n${LOADER_DOCS}`,
    );
  }

  return config;
}

function resolveLoader(configPath: string, loaderName: string) {
  try {
    return require.resolve(loaderName, {paths: [path.dirname(configPath)]});
  } catch (error) {
    // The other lines are the `require` stack.
    const [reason] = String(error).split('\n', 1);
    throw new Error(
      `Jest: Could not find the config loader '${loaderName}' of ${configPath}. Make sure it is installed.\n  ${reason}`,
      {cause: error},
    );
  }
}

function parseLoaderOptions(
  configPath: string,
  loaderOptions: string | Array<string> | undefined,
): Record<string, unknown> {
  if (loaderOptions === undefined) {
    return {};
  }

  let options: unknown;
  try {
    options = JSON.parse(String(loaderOptions));
  } catch (error) {
    throw new Error(
      `Jest: \`@jest-config-loader-options\` in ${configPath} must be JSON.\n  ${error}`,
      {cause: error},
    );
  }

  if (!isObject(options)) {
    throw new TypeError(
      `Jest: \`@jest-config-loader-options\` in ${configPath} must be a JSON object, got: ${loaderOptions}`,
    );
  }

  return options;
}
