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
import {requireOrImportModule} from 'jest-util';
import {
  JEST_CONFIG_EXT_CTS,
  JEST_CONFIG_EXT_JSON,
  JEST_CONFIG_EXT_MTS,
  JEST_CONFIG_EXT_TS,
  PACKAGE_JSON,
} from './constants';

type ConfigLoader = (
  configPath: string,
  options: Record<string, unknown>,
) => unknown;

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
): Promise<Config.InitialOptions> {
  const isTS =
    configPath.endsWith(JEST_CONFIG_EXT_TS) ||
    configPath.endsWith(JEST_CONFIG_EXT_MTS) ||
    configPath.endsWith(JEST_CONFIG_EXT_CTS);
  const isJSON = configPath.endsWith(JEST_CONFIG_EXT_JSON);
  let configObject;

  try {
    if (isTS) {
      configObject = await loadTSConfigFile(configPath);
    } else if (isJSON) {
      const fileContent = fs.readFileSync(configPath, 'utf8');
      configObject = parseJsonConfig(fileContent, configPath);
    } else {
      configObject = await requireOrImportModule<any>(configPath);
    }
  } catch (error) {
    if (isTS) {
      throw new Error(
        `Jest: Failed to parse the TypeScript config file ${configPath}\n` +
          `  ${error}\n\n` +
          '  If Node.js cannot run this file, see https://jestjs.io/docs/configuration#typescript-config-files',
        {cause: error},
      );
    }

    throw error;
  }

  if (configPath.endsWith(PACKAGE_JSON)) {
    // Event if there's no "jest" property in package.json we will still use
    // an empty object.
    configObject = configObject.jest || {};
  }

  if (typeof configObject === 'function') {
    configObject = await configObject();
  }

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

  if (!loaderName) {
    return requireOrImportModule<any>(configPath);
  }

  if (Array.isArray(loaderName)) {
    throw new TypeError(
      `Jest: You can only define a single loader through docblocks, got "${loaderName.join(
        ', ',
      )}"`,
    );
  }

  const loader = await requireOrImportModule<ConfigLoader>(
    require.resolve(loaderName, {paths: [path.dirname(configPath)]}),
  );

  if (typeof loader !== 'function') {
    throw new TypeError(
      `Jest: The config loader '${loaderName}' must export a function that returns the config as its default export.`,
    );
  }

  const config = await loader(
    configPath,
    typeof loaderOptions === 'string' ? JSON.parse(loaderOptions) : {},
  );

  if (!config) {
    throw new TypeError(
      `Jest: The config loader '${loaderName}' did not return a config.`,
    );
  }

  return config;
}
