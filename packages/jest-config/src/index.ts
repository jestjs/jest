/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import chalk from 'chalk';
import deepMerge from 'deepmerge';
import type {Config} from '@jest/types';
import {tryRealpath} from 'jest-util';
import type {LoadedConfigs} from './RawConfig';
import * as constants from './constants';
import normalize from './normalize';
import {type ProjectEntry, canBeProject} from './projects';
import readConfigFileAndSetRootDir from './readConfigFileAndSetRootDir';
import resolveConfigPath from './resolveConfigPath';
import {isJSONString, replaceRootDirInPath} from './utils';

export {isJSONString} from './utils';
export {default as loadConfig} from './loadConfig';
export type {LoadConfigOptions} from './loadConfig';
export type {NormalizedConfig, RawConfig} from './RawConfig';
export {default as normalize} from './normalize';
export {default as deprecationEntries} from './Deprecated';
export {replaceRootDirInPath} from './utils';
export {default as defaults} from './Defaults';
export {default as descriptions} from './Descriptions';
export {constants};
export type {ConfigLoader} from './readConfigFileAndSetRootDir';

type ReadConfig = {
  configPath: string | null | undefined;
  globalConfig: Config.GlobalConfig;
  hasDeprecationWarnings: boolean;
  projectConfig: Config.ProjectConfig;
};

type JestTestConfigObject = Config.InitialOptions;

type UserConfigFnObject = () => JestTestConfigObject;
type UserConfigFnPromise = () => Promise<JestTestConfigObject>;
type UserConfigFn = () => JestTestConfigObject | Promise<JestTestConfigObject>;
type UserConfigExport =
  | JestTestConfigObject
  | Promise<JestTestConfigObject>
  | UserConfigFnObject
  | UserConfigFnPromise
  | UserConfigFn;

/**
 * Type helper to make it easier to use Jest config accepts a direct JestTestConfigObject object, or a function that returns it. The function receives a JestTestConfigObject object.
 */
export function defineConfig(
  config: JestTestConfigObject,
): JestTestConfigObject;
export function defineConfig(
  config: Promise<JestTestConfigObject>,
): Promise<JestTestConfigObject>;
export function defineConfig(config: UserConfigFnObject): UserConfigFnObject;
export function defineConfig(config: UserConfigFnPromise): UserConfigFnPromise;
export function defineConfig(config: UserConfigFn): UserConfigFn;
export function defineConfig(config: UserConfigExport): UserConfigExport {
  return config;
}

/**
 * Merges two configuration objects, where the second object takes precedence over the first one.
 */
export function mergeConfig<
  D extends UserConfigExport,
  O extends UserConfigExport,
>(
  defaults: D extends Function ? never : D,
  overrides: O extends Function ? never : O,
): JestTestConfigObject {
  if (typeof defaults === 'function' || typeof overrides === 'function') {
    throw new TypeError('Cannot merge config in form of callback');
  }

  return deepMerge.all([defaults, overrides]);
}

export async function readConfig(
  argv: Config.Argv,
  packageRootOrConfig: string | Config.InitialOptions,
  // Whether it needs to look into `--config` arg passed to CLI.
  // It only used to read initial config. If the initial config contains
  // `project` property, we don't want to read `--config` value and rather
  // read individual configs for every project.
  skipArgvConfigOption?: boolean,
  parentConfigDirname?: string | null,
  projectIndex = Infinity,
  skipMultipleConfigError = false,
  // Whether this config is read only as a project. `readConfigs` decides it,
  // as it is the only place that knows which config supplies the global config.
  isProjectOptions = false,
  // Without it, `process.cwd()` is read each time, as a config can change it.
  cwd?: string,
): Promise<ReadConfig> {
  const initialOptions = await readInitialOptions(argv.config, {
    cwd,
    packageRootOrConfig,
    parentConfigDirname,
    readFromCwd: skipArgvConfigOption,
    skipMultipleConfigError,
  });

  return normalizeInitialOptions(
    initialOptions,
    argv,
    projectIndex,
    isProjectOptions,
    cwd,
  );
}

const normalizeInitialOptions = async (
  {
    config,
    configPath,
  }: {config: Config.InitialOptions; configPath: string | null},
  argv: Config.Argv,
  projectIndex: number,
  isProjectOptions: boolean,
  cwd?: string,
  projects?: Array<ProjectEntry>,
): Promise<ReadConfig> => {
  const {options, hasDeprecationWarnings} = await normalize(
    config,
    argv,
    configPath,
    projectIndex,
    isProjectOptions,
    cwd,
  );
  if (projects) {
    options.projects = projects as Array<string>;
  }

  const {globalConfig, projectConfig} = groupOptions(options);
  return {
    configPath,
    globalConfig,
    hasDeprecationWarnings,
    projectConfig,
  };
};

const groupOptions = (
  options: Config.ProjectConfig & Config.GlobalConfig,
): {
  globalConfig: Config.GlobalConfig;
  projectConfig: Config.ProjectConfig;
} => ({
  globalConfig: Object.freeze({
    bail: options.bail,
    changedFilesWithAncestor: options.changedFilesWithAncestor,
    changedSince: options.changedSince,
    ci: options.ci,
    collectCoverage: options.collectCoverage,
    collectCoverageFrom: options.collectCoverageFrom,
    collectTests: options.collectTests,
    coverageDirectory: options.coverageDirectory,
    coverageProvider: options.coverageProvider,
    coverageReporters: options.coverageReporters,
    coverageThreshold: options.coverageThreshold,
    detectLeaks: options.detectLeaks,
    detectOpenHandles: options.detectOpenHandles,
    errorOnDeprecated: options.errorOnDeprecated,
    expand: options.expand,
    filter: options.filter,
    findRelatedTests: options.findRelatedTests,
    forceExit: options.forceExit,
    globalSetup: options.globalSetup,
    globalTeardown: options.globalTeardown,
    json: options.json,
    lastCommit: options.lastCommit,
    listTests: options.listTests,
    logHeapUsage: options.logHeapUsage,
    maxConcurrency: options.maxConcurrency,
    maxWorkers: options.maxWorkers,
    noSCM: undefined,
    noStackTrace: options.noStackTrace,
    nonFlagArgs: options.nonFlagArgs,
    notify: options.notify,
    notifyMode: options.notifyMode,
    onlyChanged: options.onlyChanged,
    onlyFailures: options.onlyFailures,
    openHandlesTimeout: options.openHandlesTimeout,
    outputFile: options.outputFile,
    passWithNoTests: options.passWithNoTests,
    projects: options.projects,
    randomize: options.randomize,
    replname: options.replname,
    reporters: options.reporters,
    rootDir: options.rootDir,
    runInBand: options.runInBand,
    runTestsByPath: options.runTestsByPath,
    seed: options.seed,
    shard: options.shard,
    showSeed: options.showSeed,
    silent: options.silent,
    skipFilter: options.skipFilter,
    snapshotFormat: options.snapshotFormat,
    testFailureExitCode: options.testFailureExitCode,
    testNamePattern: options.testNamePattern,
    testPathPatterns: options.testPathPatterns,
    testResultsProcessor: options.testResultsProcessor,
    testSequencer: options.testSequencer,
    testTimeout: options.testTimeout,
    updateSnapshot: options.updateSnapshot,
    useStderr: options.useStderr,
    verbose: options.verbose,
    waitForUnhandledRejections: options.waitForUnhandledRejections,
    watch: options.watch,
    watchAll: options.watchAll,
    watchPlugins: options.watchPlugins,
    watchman: options.watchman,
    workerGracefulExitTimeout: options.workerGracefulExitTimeout,
    workerIdleMemoryLimit: options.workerIdleMemoryLimit,
    workerThreads: options.workerThreads,
  }),
  projectConfig: Object.freeze({
    automock: options.automock,
    cache: options.cache,
    cacheDirectory: options.cacheDirectory,
    clearMocks: options.clearMocks,
    collectCoverage: options.collectCoverage,
    collectCoverageFrom: options.collectCoverageFrom,
    coverageDirectory: options.coverageDirectory,
    coveragePathIgnorePatterns: options.coveragePathIgnorePatterns,
    coverageProvider: options.coverageProvider,
    cwd: options.cwd,
    dependencyExtractor: options.dependencyExtractor,
    detectLeaks: options.detectLeaks,
    detectOpenHandles: options.detectOpenHandles,
    displayName: options.displayName,
    errorOnDeprecated: options.errorOnDeprecated,
    extensionsToTreatAsEsm: options.extensionsToTreatAsEsm,
    fakeTimers: options.fakeTimers,
    filter: options.filter,
    forceCoverageMatch: options.forceCoverageMatch,
    globalSetup: options.globalSetup,
    globalTeardown: options.globalTeardown,
    globals: options.globals,
    haste: options.haste,
    id: options.id,
    injectGlobals: options.injectGlobals,
    moduleDirectories: options.moduleDirectories,
    moduleFileExtensions: options.moduleFileExtensions,
    moduleNameMapper: options.moduleNameMapper,
    modulePathIgnorePatterns: options.modulePathIgnorePatterns,
    modulePaths: options.modulePaths,
    openHandlesTimeout: options.openHandlesTimeout,
    prettierPath: options.prettierPath,
    resetMocks: options.resetMocks,
    resetModules: options.resetModules,
    resolver: options.resolver,
    restoreMocks: options.restoreMocks,
    rootDir: options.rootDir,
    roots: options.roots,
    runner: options.runner,
    runnerOptions: options.runnerOptions,
    runtime: options.runtime,
    setupFiles: options.setupFiles,
    setupFilesAfterEnv: options.setupFilesAfterEnv,
    silent: options.silent,
    skipFilter: options.skipFilter,
    skipNodeResolution: options.skipNodeResolution,
    slowTestThreshold: options.slowTestThreshold,
    snapshotFormat: options.snapshotFormat,
    snapshotResolver: options.snapshotResolver,
    snapshotSerializers: options.snapshotSerializers,
    testEnvironment: options.testEnvironment,
    testEnvironmentOptions: options.testEnvironmentOptions,
    testLocationInResults: options.testLocationInResults,
    testMatch: options.testMatch,
    testPathIgnorePatterns: options.testPathIgnorePatterns,
    testRegex: options.testRegex,
    testRunner: options.testRunner,
    testTimeout: options.testTimeout,
    transform: options.transform,
    transformIgnorePatterns: options.transformIgnorePatterns,
    unmockedModulePathPatterns: options.unmockedModulePathPatterns,
    verbose: options.verbose,
    waitForUnhandledRejections: options.waitForUnhandledRejections,
    watchPathIgnorePatterns: options.watchPathIgnorePatterns,
  }),
});

const ensureNoDuplicateConfigs = (
  parsedConfigs: Array<ReadConfig>,
  projects: Config.GlobalConfig['projects'],
) => {
  if (projects.length <= 1) {
    return;
  }

  const configPathMap = new Map();

  for (const config of parsedConfigs) {
    const {configPath} = config;

    if (configPathMap.has(configPath)) {
      const message = `Whoops! Two projects resolved to the same config path: ${chalk.bold(
        String(configPath),
      )}:

  Project 1: ${chalk.bold(projects[parsedConfigs.indexOf(config)])}
  Project 2: ${chalk.bold(
    projects[parsedConfigs.indexOf(configPathMap.get(configPath))],
  )}

This usually means that your ${chalk.bold(
        '"projects"',
      )} config includes a directory that doesn't have any configuration recognizable by Jest. Please fix it.
`;

      throw new Error(message);
    }
    if (configPath !== null) {
      configPathMap.set(configPath, config);
    }
  }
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
  {
    cwd = process.cwd(),
    packageRootOrConfig = cwd,
    parentConfigDirname = null,
    readFromCwd = false,
    skipMultipleConfigError = false,
  }: ReadJestConfigOptions = {},
): Promise<{config: Config.InitialOptions; configPath: string | null}> {
  if (typeof packageRootOrConfig !== 'string') {
    if (parentConfigDirname) {
      const rawOptions = packageRootOrConfig;
      rawOptions.rootDir = rawOptions.rootDir
        ? replaceRootDirInPath(parentConfigDirname, rawOptions.rootDir)
        : parentConfigDirname;
      return {config: rawOptions, configPath: null};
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
      // NOTE: we might need to resolve this dir to an absolute path in the future
      initialOptions.rootDir ||= packageRootOrConfig;
      return {config: initialOptions, configPath: null};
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
    return {config: await readConfigFileAndSetRootDir(configPath), configPath};
  }
  // Otherwise just try to find config in the current rootDir.
  const configPath = resolveConfigPath(
    packageRootOrConfig,
    cwd,
    skipMultipleConfigError,
  );
  return {config: await readConfigFileAndSetRootDir(configPath), configPath};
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
//
// `loaded` has the options of config files that are already read. They are used
// in place of the files of the only project path and of its `projects`.
export async function readConfigs(
  argv: Config.Argv,
  projectPaths: Array<string>,
  options: {
    cwd?: string;
    /** @internal */
    loaded?: LoadedConfigs;
  } = {},
): Promise<{
  globalConfig: Config.GlobalConfig;
  configs: Array<Config.ProjectConfig>;
  hasDeprecationWarnings: boolean;
}> {
  const {cwd: givenCwd, loaded} = options;
  let globalConfig: Config.GlobalConfig | undefined;
  let hasDeprecationWarnings;
  let configs: Array<Config.ProjectConfig> = [];
  let projects = projectPaths;
  let isAlreadyRead = false;
  let configPath: string | null | undefined;

  const startDirectory = givenCwd ?? process.cwd();
  const cwd =
    process.platform === 'win32' ? tryRealpath(startDirectory) : startDirectory;

  if (projectPaths.length === 1) {
    const projectPath = projects[0];
    const skipArgvConfigOption = false;
    const parentConfigDirname = null;
    // Becomes part of the project's `id`, so it has to be the index that the
    // project would get below.
    const projectIndex = 0;
    const parsedConfig = loaded
      ? await normalizeInitialOptions(
          loaded.root,
          argv,
          projectIndex,
          false,
          givenCwd,
          loaded.projectEntries,
        )
      : await readConfig(
          argv,
          projectPath,
          skipArgvConfigOption,
          parentConfigDirname,
          projectIndex,
          undefined,
          undefined,
          givenCwd,
        );
    configPath = parsedConfig.configPath;

    hasDeprecationWarnings = parsedConfig.hasDeprecationWarnings;
    globalConfig = parsedConfig.globalConfig;
    configs = [parsedConfig.projectConfig];
    if (globalConfig.projects && globalConfig.projects.length > 0) {
      // Even though we had one project in CLI args, there might be more
      // projects defined in the config.
      // In other words, if this was a single project,
      // and its config has `projects` settings, use that value instead.
      projects = globalConfig.projects;
    }
    // `--projects` ends up in the config too, so the only project listed there
    // can be the one that was just read. If there is a `--config`, a project in
    // another directory can have a config of its own, which was not read. JSON
    // in `--config` has no path, and is used instead of the project's config.
    isAlreadyRead =
      projects.length === 1 &&
      typeof projects[0] === 'string' &&
      canBeProject(projects[0], givenCwd) &&
      path.resolve(givenCwd ?? '', projects[0]) ===
        path.resolve(givenCwd ?? '', projectPath) &&
      (projects[0] === cwd ||
        configPath === null ||
        resolveConfigPath(projects[0], cwd) === configPath);

    if (loaded?.projects) {
      projects = loaded.projects.map(({entry}) => entry as string);
      isAlreadyRead =
        loaded.projectEntries?.length === 0 ||
        (projects.length === 1 && loaded.projects[0] === loaded.root);
      if (!isAlreadyRead) {
        configs = [];
      }
    }
  } else if (projectPaths.length > 1 && argv.config) {
    // Every per-project read below sets `skipArgvConfigOption`, so this is the
    // only place `--config` is read for the global scope.
    const parsedConfig = await readConfig(
      argv,
      startDirectory,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      givenCwd,
    );
    configPath = parsedConfig.configPath;
    hasDeprecationWarnings = parsedConfig.hasDeprecationWarnings;
    globalConfig = parsedConfig.globalConfig;
  }

  if (!isAlreadyRead && projects.length > 0) {
    const projectIsCwd = projects[0] === cwd;

    const parsedConfigs = await Promise.all(
      projects
        .filter(
          root =>
            loaded?.projects ||
            typeof root !== 'string' ||
            canBeProject(root, givenCwd),
        )
        .map((root, projectIndex) => {
          const loadedProject = loaded?.projects?.[projectIndex];
          if (loadedProject) {
            const suppliesGlobalConfig =
              configPath != null && loadedProject.configPath === configPath;
            return normalizeInitialOptions(
              loadedProject,
              argv,
              projectIndex,
              !suppliesGlobalConfig,
              givenCwd,
            );
          }

          const projectIsTheOnlyProject =
            projectIndex === 0 && projects.length === 1;
          const skipArgvConfigOption = !(
            projectIsTheOnlyProject && projectIsCwd
          );
          const parentConfigDirname = configPath
            ? path.dirname(configPath)
            : cwd;
          // The config that supplies the global config must not be validated
          // as a project config - its global options are in the right place.
          //
          // When `skipArgvConfigOption` is already `false`, this project's
          // `readConfig` call below reads `argv.config` itself, so it
          // necessarily supplies the global config - checking
          // `resolveConfigPath(root, cwd, ...)` here is both redundant and
          // unsafe, since `root` (typically `cwd`) may have no discoverable
          // config of its own to traverse to.
          const suppliesGlobalConfig =
            !skipArgvConfigOption ||
            (globalConfig == null && projectIndex === 0) ||
            (configPath != null &&
              typeof root === 'string' &&
              resolveConfigPath(root, cwd, projectIsCwd) === configPath);

          return readConfig(
            argv,
            root,
            skipArgvConfigOption,
            parentConfigDirname,
            projectIndex,
            // we wanna skip the warning if this is the "main" project
            projectIsCwd,
            skipArgvConfigOption && !suppliesGlobalConfig,
            givenCwd,
          );
        }),
    );

    ensureNoDuplicateConfigs(parsedConfigs, projects);
    configs = parsedConfigs.map(({projectConfig}) => projectConfig);
    if (!hasDeprecationWarnings) {
      hasDeprecationWarnings = parsedConfigs.some(
        ({hasDeprecationWarnings}) => hasDeprecationWarnings,
      );
    }
    // If no config was passed initially, use the one from the first project
    // TODO: In the next major, read the global config from `process.cwd()` when
    // several projects are passed without `--config`, the way the `argv.config`
    // branch above does, and drop this fallback. Today the first project
    // doubles as the root config, so its global options apply to the whole run
    // while the same options in the other projects are ignored.
    if (!globalConfig) {
      globalConfig = parsedConfigs[0].globalConfig;
    }
  }

  if (!globalConfig || configs.length === 0) {
    throw new Error('jest: No configuration found for any project.');
  }

  return {
    configs,
    globalConfig,
    hasDeprecationWarnings: !!hasDeprecationWarnings,
  };
}
