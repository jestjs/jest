/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {type URL, fileURLToPath, pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import type {Config} from '@jest/types';
import {format as prettyFormat} from 'pretty-format';
import copyPlainValues from './copyPlainValues';
import loadConfig, {
  type FromOptions,
  checkFromOptions,
  loadPlainConfig,
} from './loadConfig';
import type {LoadedConfig, LoadedConfigs} from './loadConfigs';
import {
  GLOBAL_ONLY_OPTIONS,
  normalizeRootDir,
  omitUndefinedValues,
  validateOptions,
} from './normalize';
import {normalizeConfigs} from './normalizeConfigs';
import {isUrlObject} from './pathOrUrl';
import type {ProjectEntry} from './projects';
import {replaceRootDirInPath} from './utils';

// A tool can have a copy of `jest-config` of its own, whose classes are not the
// ones of this file.
const RAW_CONFIG = Symbol.for('jest.RawConfig');
const NORMALIZED_CONFIG = Symbol.for('jest.NormalizedConfig');

const hasMark = (value: unknown, mark: symbol) =>
  typeof value === 'object' && value !== null && mark in value;

/**
 * The configs that Jest runs with.
 *
 * @experimental
 */
export class NormalizedConfig {
  readonly globalConfig: Config.GlobalConfig;
  /**
   * One config for every project, in the order of `RawConfig.projects`, or a
   * single one without projects.
   */
  readonly projectConfigs: ReadonlyArray<Config.ProjectConfig>;

  private constructor(
    globalConfig: Config.GlobalConfig,
    projectConfigs: Array<Config.ProjectConfig>,
  ) {
    this.globalConfig = Object.freeze(copyPlainValues(globalConfig));
    this.projectConfigs = Object.freeze(
      projectConfigs.map(config => Object.freeze(copyPlainValues(config))),
    );
  }

  /**
   * Resolves with the normalized form of a config in any form. A
   * `NormalizedConfig` is returned as it is, and all other forms go through
   * `RawConfig.from`.
   */
  static async from(
    config: string | URL | Config.InitialOptions | RawConfig | NormalizedConfig,
    options: FromOptions = {},
  ): Promise<NormalizedConfig> {
    checkFromOptions(options);
    if (NormalizedConfig.isNormalizedConfig(config)) {
      return config;
    }
    const rawConfig = await RawConfig.from(config, options);
    return rawConfig.normalize();
  }

  /** @internal */
  static create(
    globalConfig: Config.GlobalConfig,
    projectConfigs: Array<Config.ProjectConfig>,
  ): NormalizedConfig {
    return new NormalizedConfig(globalConfig, projectConfigs);
  }

  /** Also recognises a `NormalizedConfig` of another copy of `jest-config`. */
  static isNormalizedConfig(value: unknown): value is NormalizedConfig {
    return hasMark(value, NORMALIZED_CONFIG);
  }
}
Object.defineProperty(NormalizedConfig.prototype, NORMALIZED_CONFIG, {
  value: true,
});

const frozenCopy = <T extends object>(value: T): T => {
  const copies = new Map<unknown, unknown>();
  // The options can also be a class instance, which `copyPlainValues` keeps.
  const copy = copyPlainValues({...value}, copies);
  for (const nestedCopy of copies.values()) {
    Object.freeze(nestedCopy);
  }
  return copy;
};

function checkProjectList(projects: unknown): void {
  if (!Array.isArray(projects)) {
    throw new TypeError(
      `Jest: \`projects\` of a \`RawConfig\` must be an array, but is: ${prettyFormat(projects)}`,
    );
  }
}

type RawOptions = Omit<Config.InitialOptions, 'preset' | 'projects'>;

/**
 * The options of a config file or of an inline project, with the ones of its
 * preset. They have the shape of a config file, without defaults.
 *
 * @experimental
 */
export class RawConfig {
  /**
   * The options, which can be changed. `preset` is already applied, and the
   * projects are in `RawConfig.projects`, so neither can be set here.
   */
  options: RawOptions;
  /**
   * The projects that the config lists. They can be changed, removed and added.
   * If it is empty, the config itself is the only project. A config that lists
   * itself has its own `RawConfig` here, with options of its own.
   */
  projects: Array<RawConfig> = [];
  /** @internal */
  private readonly _configPath: string | undefined;
  /** @internal */
  private readonly _loadedConfig: LoadedConfig;
  /** @internal */
  private _loadedProjects: ReadonlyArray<RawConfig> = [];
  /** @internal */
  private _projectEntries?: Array<ProjectEntry>;
  // Validation handles a global option differently in the root and in a project.
  /** @internal */
  private _validatedRootOptions: RawOptions;
  /** @internal */
  private _validatedProjectOptions: RawOptions;
  /** @internal */
  private readonly _source: Readonly<Config.InitialOptions>;

  private constructor(
    loadedConfig: LoadedConfig,
    configPath: string | undefined,
  ) {
    const options = copyPlainValues(loadedConfig.options);
    delete options.preset;
    delete options.projects;

    this.options = options;
    this._configPath = configPath;
    this._loadedConfig = loadedConfig;
    this._validatedRootOptions = copyPlainValues(options);
    this._validatedProjectOptions = copyPlainValues(options);
    const notValidatedOptions = loadedConfig.isProjectOptions
      ? this._validatedRootOptions
      : this._validatedProjectOptions;
    for (const name of Object.keys(loadedConfig.source)) {
      delete notValidatedOptions[name as keyof RawOptions];
    }
    this._source = frozenCopy(loadedConfig.source);
  }

  /**
   * Resolves with the `RawConfig` of a path or a `file:` URL of a config file,
   * or of an object with the options of one. A `RawConfig` is returned as it is. `cwd` and
   * `setNodeEnv` are the ones of `loadConfig`. An object without a `rootDir`
   * gets `cwd`.
   */
  static async from(
    config: string | URL | Config.InitialOptions | RawConfig,
    options: FromOptions = {},
  ): Promise<RawConfig> {
    checkFromOptions(options);
    if (RawConfig.isRawConfig(config)) {
      return config;
    }
    return typeof config === 'string' || isUrlObject(config)
      ? loadConfig({...options, config})
      : loadPlainConfig(config, options);
  }

  /**
   * Marks a `RawConfig` for other copies of `jest-config`, and tells them the
   * config file of a project. An inline project has none, and its `configUrl`
   * is the file that lists it.
   *
   * @internal
   */
  get [RAW_CONFIG](): {configPath?: string | null} {
    return {configPath: this._loadedConfig.configPath};
  }

  /** Also recognises a `RawConfig` of another copy of `jest-config`. */
  static isRawConfig(value: unknown): value is RawConfig {
    return hasMark(value, RAW_CONFIG);
  }

  /** @internal */
  static fromLoadedConfigs(
    {projects, root}: LoadedConfigs & {root: LoadedConfig},
    configPath?: string,
  ): RawConfig {
    const rawConfig = new RawConfig(root, configPath);
    const projectEntries = root.options.projects;

    if (projectEntries && projectEntries.length > 0) {
      rawConfig.projects = projects.map(
        project => new RawConfig(project, project.configPath ?? configPath),
      );
    }
    rawConfig._loadedProjects = [...rawConfig.projects];
    rawConfig._projectEntries = projectEntries;

    return rawConfig;
  }

  /**
   * The `file:` URL of the config file, like `import.meta.url`. For a project
   * that is an object in `projects`, it is the file that lists the project. A
   * config that `RawConfig.from` made from an object has none.
   */
  get configUrl(): string | undefined {
    return this._configPath && pathToFileURL(this._configPath).href;
  }

  /**
   * The options as they are written in the config file, also `preset` and
   * `projects`, without `overrides`. They are for reading only: `normalize` uses
   * `options`.
   */
  get source(): Readonly<Config.InitialOptions> {
    return this._source;
  }

  /**
   * Resolves with the configs that Jest would run with. It fills in the
   * defaults, makes paths absolute and resolves modules, as in a run. No config
   * file or preset is loaded.
   *
   * The result does not change when the options change later, and this can be
   * called again after a change.
   */
  async normalize(): Promise<NormalizedConfig> {
    const {configs, globalConfig} = await normalizeConfigs(
      this._getLoadedConfigs(),
      {$0: '', _: []},
    );
    return NormalizedConfig.create(globalConfig, configs);
  }

  /** @internal */
  private _getLoadedConfigs(): LoadedConfigs {
    this._checkValues();

    const isLoadedList =
      this.projects.length === this._loadedProjects.length &&
      this.projects.every(
        (project, index) => project === this._loadedProjects[index],
      );
    const listedProjects = this.projects.map(project =>
      this._toThisCopy(project),
    );
    const projectEntries =
      (isLoadedList
        ? this._projectEntries
        : listedProjects.map(({_entry}) => _entry)) ?? [];

    const root = this._getLoadedConfig(false);
    root.options.projects = projectEntries as Config.InitialOptions['projects'];
    if (projectEntries.length === 0) {
      return {projectEntries, projects: [root], root};
    }

    const projects = listedProjects.map(project => {
      if (project === this) {
        return root;
      }
      const {configPath} = project._loadedConfig;
      const isRootConfig =
        project._loadedConfig === this._loadedConfig ||
        (configPath !== null && configPath === root.configPath);
      return project._getLoadedConfig(!isRootConfig);
    });
    return {projectEntries, projects, root};
  }

  // Only uses the public members and the mark, as the other copy can be another
  // version.
  /** @internal */
  private _toThisCopy(rawConfig: RawConfig): RawConfig {
    if (rawConfig instanceof RawConfig) {
      return rawConfig;
    }
    const project = rawConfig as RawConfig;
    const {configPath = null} = project[RAW_CONFIG];
    const {configUrl, options, source} = project;
    return new RawConfig(
      {
        configPath,
        cwd: this._loadedConfig.cwd,
        hasDeprecationWarnings: false,
        isProjectOptions: true,
        options: {...options} as Config.InitialOptionsWithRootDir,
        source,
      },
      configUrl && fileURLToPath(configUrl),
    );
  }

  /**
   * The config as `globalConfig.projects` lists it.
   *
   * @internal
   */
  private get _entry(): ProjectEntry {
    const {configPath, source} = this._loadedConfig;
    return configPath ?? (source as Config.InitialProjectOptions);
  }

  /** @internal */
  private _getLoadedConfig(isProjectOptions: boolean): LoadedConfig {
    const options = omitUndefinedValues(copyPlainValues({...this.options}));
    const hasDeprecationWarnings = this._validateChanges(
      options,
      isProjectOptions,
    );

    const cwd = this._loadedConfig.cwd ?? process.cwd();
    if (options.rootDir) {
      options.rootDir = replaceRootDirInPath(
        this._configPath ? path.dirname(this._configPath) : cwd,
        options.rootDir,
      );
    }
    return {
      ...this._loadedConfig,
      hasDeprecationWarnings,
      isProjectOptions,
      options: normalizeRootDir(options, cwd),
    };
  }

  // Loading has validated the options of the file, and never validates the ones
  // of a preset.
  /** @internal */
  private _validateChanges(
    options: RawOptions,
    isProjectOptions: boolean,
  ): boolean {
    const sameRole = isProjectOptions
      ? this._validatedProjectOptions
      : this._validatedRootOptions;
    const otherRole = isProjectOptions
      ? this._validatedRootOptions
      : this._validatedProjectOptions;

    const optionsToValidate = Object.fromEntries(
      Object.entries(options).filter(([key, value]) => {
        const name = key as keyof RawOptions;
        const isValidated =
          isDeepStrictEqual(value, sameRole[name]) ||
          (!GLOBAL_ONLY_OPTIONS.has(name) &&
            isDeepStrictEqual(value, otherRole[name]));
        return !isValidated;
      }),
    );
    const result = validateOptions(optionsToValidate, isProjectOptions);

    if (isProjectOptions) {
      this._validatedProjectOptions = copyPlainValues(options);
    } else {
      this._validatedRootOptions = copyPlainValues(options);
    }
    return (
      this._loadedConfig.hasDeprecationWarnings || result.hasDeprecationWarnings
    );
  }

  /** @internal */
  private _checkValues(): void {
    checkProjectList(this.projects);
    for (const rawConfig of [this, ...this.projects]) {
      if (!RawConfig.isRawConfig(rawConfig)) {
        throw new TypeError(
          `Jest: \`projects\` of a \`RawConfig\` can only have other \`RawConfig\` objects, but has: ${prettyFormat(rawConfig)}`,
        );
      }
      const options: Config.InitialOptions = rawConfig.options;
      if (typeof options !== 'object' || options === null) {
        throw new TypeError(
          `Jest: \`options\` of a \`RawConfig\` must be an object, but is: ${prettyFormat(options)}`,
        );
      }
      if (options.projects !== undefined) {
        throw new TypeError(
          'Jest: `options` of a `RawConfig` cannot have `projects`. Change the list in `projects` of the `RawConfig` instead.',
        );
      }
      if (options.preset !== undefined) {
        throw new TypeError(
          'Jest: `options` of a `RawConfig` cannot have `preset`, because presets are already applied. Pass it in `overrides` of `loadConfig` instead.',
        );
      }
      checkProjectList(rawConfig.projects);
      if (rawConfig !== this && rawConfig.projects.length > 0) {
        throw new TypeError(
          'Jest: A project in `projects` of a `RawConfig` has projects of its own, which Jest does not support.',
        );
      }
    }
  }
}
