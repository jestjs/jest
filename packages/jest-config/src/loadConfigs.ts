/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Config} from '@jest/types';
import {tryRealpath} from 'jest-util';
import {type LoadedOptions, loadOptions} from './normalize';
import {type ProjectEntry, canBeProject} from './projects';
import readConfigFileAndSetRootDir from './readConfigFileAndSetRootDir';
import resolveConfigPath from './resolveConfigPath';
import {isJSONString, replaceRootDirInPath} from './utils';

export type LoadedConfig = LoadedOptions & {
  /** An inline project and JSON in `--config` have none. */
  configPath: string | null;
  isProjectOptions: boolean;
  /** The options of the file, without flags, the preset and the `rootDir`. */
  writtenOptions: Config.InitialOptions;
};

export type LoadedConfigs = {
  /** The projects as they are listed, also files that are not configs. */
  projectEntries: Array<ProjectEntry>;
  /** Has the same object as `root` if that is a project. */
  projects: Array<LoadedConfig>;
  /** The global config. Without it, the first project supplies that. */
  root?: LoadedConfig;
};

export interface ReadJestConfigOptions {
  /**
   * The directory that relative paths are relative to (default is
   * `process.cwd()`)
   */
  cwd?: string;
  /**
   * The package root or deserialized config (default is cwd)
   */
  packageRootOrConfig?: string | Config.InitialOptions;
  /**
   * When the `packageRootOrConfig` contains config, this parameter should
   * contain the dirname of the parent config
   */
  parentConfigDirname?: null | string;
  /**
   * Indicates whether or not to read the specified config file from disk.
   * When true, jest will read try to read config from the current working directory.
   * (default is false)
   */
  readFromCwd?: boolean;
  /**
   * Indicates whether or not to ignore the error of jest finding multiple config files.
   * (default is false)
   */
  skipMultipleConfigError?: boolean;
}

/**
 * Reads the jest config, without validating them or filling it out with defaults.
 * @param config The path to the file or serialized config.
 * @param param1 Additional options
 * @returns The raw initial config (not validated)
 */
export async function readInitialOptions(
  config?: string,
  options?: ReadJestConfigOptions,
): Promise<{config: Config.InitialOptions; configPath: string | null}> {
  const {config: initialOptions, configPath} = await readOptions(
    config,
    options,
  );
  return {config: initialOptions, configPath};
}

async function readOptions(
  config?: string,
  {
    cwd = process.cwd(),
    packageRootOrConfig = cwd,
    parentConfigDirname = null,
    readFromCwd = false,
    skipMultipleConfigError = false,
  }: ReadJestConfigOptions = {},
): Promise<{
  config: Config.InitialOptions;
  configPath: string | null;
  writtenOptions: Config.InitialOptions;
}> {
  if (typeof packageRootOrConfig !== 'string') {
    if (parentConfigDirname) {
      const rootDir = packageRootOrConfig.rootDir
        ? replaceRootDirInPath(parentConfigDirname, packageRootOrConfig.rootDir)
        : parentConfigDirname;
      return {
        config: {...packageRootOrConfig, rootDir},
        configPath: null,
        writtenOptions: packageRootOrConfig,
      };
    }
    throw new Error(
      'Jest: Cannot use configuration as an object without a file path.',
    );
  }
  if (isJSONString(config)) {
    try {
      // A JSON string was passed to `--config` argument and we can parse it
      // and use as is.
      const initialOptions = JSON.parse(config);
      const writtenOptions = {...initialOptions};
      // NOTE: we might need to resolve this dir to an absolute path in the future
      initialOptions.rootDir ||= packageRootOrConfig;
      return {config: initialOptions, configPath: null, writtenOptions};
    } catch {
      throw new Error(
        'There was an error while parsing the `--config` argument as a JSON string.',
      );
    }
  }
  if (!readFromCwd && typeof config == 'string') {
    // A string passed to `--config`, which is either a direct path to the config
    // or a path to directory containing `package.json`, `jest.config.js` or `jest.config.ts`
    const configPath = resolveConfigPath(config, cwd, skipMultipleConfigError);
    return {...(await readConfigFileAndSetRootDir(configPath)), configPath};
  }
  // Otherwise just try to find config in the current rootDir.
  const configPath = resolveConfigPath(
    packageRootOrConfig,
    cwd,
    skipMultipleConfigError,
  );
  return {...(await readConfigFileAndSetRootDir(configPath)), configPath};
}

/**
 * The first stage of reading a config, see `loadOptions`.
 */
export async function loadSingleConfig(
  argv: Config.Argv,
  packageRootOrConfig: string | Config.InitialOptions,
  {
    isProjectOptions = false,
    overrides,
    ...readOptionsOptions
  }: Omit<ReadJestConfigOptions, 'packageRootOrConfig'> & {
    isProjectOptions?: boolean;
    overrides?: Config.InitialOptions;
  },
): Promise<LoadedConfig> {
  const {config, configPath, writtenOptions} = await readOptions(argv.config, {
    ...readOptionsOptions,
    packageRootOrConfig,
  });
  const loadedOptions = await loadOptions(
    config,
    argv,
    isProjectOptions,
    readOptionsOptions.cwd,
    overrides,
  );

  return {...loadedOptions, configPath, isProjectOptions, writtenOptions};
}

// Possible scenarios:
//  1. jest --config config.json
//  2. jest --projects p1 p2
//  3. jest --projects p1 p2 --config config.json
//  4. jest --projects p1
//  5. jest
//
// If no projects are specified, process.cwd() will be used as the default
// (and only) project.
//
// Relative paths are resolved from `cwd`, as if Jest was started there.
export async function loadConfigs(
  argv: Config.Argv,
  projectPaths: Array<string>,
  {
    cwd: givenCwd,
    overrides,
    rootOptions,
  }: {
    cwd?: string;
    /** Replace the same options of the root config and of every project. */
    overrides?: Config.InitialOptions;
    /** Used in place of the config file of the only project path. */
    rootOptions?: Config.InitialOptions;
  } = {},
): Promise<LoadedConfigs> {
  const startDirectory = givenCwd ?? process.cwd();
  const cwd =
    process.platform === 'win32' ? tryRealpath(startDirectory) : startDirectory;

  let projectEntries: Array<ProjectEntry> = projectPaths;
  let root: LoadedConfig | undefined;

  if (projectPaths.length === 1) {
    const [projectPath] = projectPaths;
    root = await loadSingleConfig(argv, rootOptions ?? projectPath, {
      cwd: givenCwd,
      overrides,
      parentConfigDirname: rootOptions && startDirectory,
    });

    const listedProjects = root.options.projects;
    if (listedProjects && listedProjects.length > 0) {
      // Even though we had one project in CLI args, there might be more
      // projects defined in the config.
      // In other words, if this was a single project,
      // and its config has `projects` settings, use that value instead.
      projectEntries = listedProjects;
    }

    // `--projects` ends up in the config too, so the only project listed there
    // can be the one that was just read. If there is a `--config`, a project in
    // another directory can have a config of its own, which was not read. JSON
    // in `--config` has no path, and is used instead of the project's config.
    const [firstEntry] = projectEntries;
    const isAlreadyRead =
      projectEntries.length === 1 &&
      typeof firstEntry === 'string' &&
      canBeProject(firstEntry, givenCwd) &&
      path.resolve(givenCwd ?? '', firstEntry) ===
        path.resolve(givenCwd ?? '', projectPath) &&
      (firstEntry === cwd ||
        root.configPath === null ||
        resolveConfigPath(firstEntry, cwd) === root.configPath);
    if (isAlreadyRead) {
      return {projectEntries, projects: [root], root};
    }
  } else if (projectPaths.length > 1 && argv.config) {
    // Every per-project read below sets `readFromCwd`, so this is the only
    // place `--config` is read for the global scope.
    root = await loadSingleConfig(argv, startDirectory, {
      cwd: givenCwd,
      overrides,
    });
  }

  const configPath = root?.configPath;
  const projectIsCwd = projectEntries[0] === cwd;

  const projects = await Promise.all(
    projectEntries
      .filter(
        project =>
          typeof project !== 'string' || canBeProject(project, givenCwd),
      )
      .map((project, projectIndex) => {
        const projectIsTheOnlyProject =
          projectIndex === 0 && projectEntries.length === 1;
        const readFromCwd = !(projectIsTheOnlyProject && projectIsCwd);
        // The config that supplies the global config must not be validated
        // as a project config - its global options are in the right place.
        //
        // When `readFromCwd` is already `false`, this project's
        // `loadSingleConfig` call below reads `argv.config` itself, so it
        // necessarily supplies the global config - checking
        // `resolveConfigPath(project, cwd, ...)` here is both redundant and
        // unsafe, since `project` (typically `cwd`) may have no discoverable
        // config of its own to traverse to.
        const suppliesGlobalConfig =
          !readFromCwd ||
          (!root && projectIndex === 0) ||
          (configPath != null &&
            typeof project === 'string' &&
            resolveConfigPath(project, cwd, projectIsCwd) === configPath);

        return loadSingleConfig(argv, project, {
          cwd: givenCwd,
          isProjectOptions: !suppliesGlobalConfig,
          overrides,
          parentConfigDirname: configPath ? path.dirname(configPath) : cwd,
          readFromCwd,
          // we wanna skip the warning if this is the "main" project
          skipMultipleConfigError: projectIsCwd,
        });
      }),
  );

  return {projectEntries, projects, root};
}
