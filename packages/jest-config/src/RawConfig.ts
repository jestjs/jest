/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import type {Config} from '@jest/types';
import {format as prettyFormat} from 'pretty-format';
import copyPlainValues from './copyPlainValues';
import type {LoadedConfig, LoadedConfigs} from './loadConfigs';
import {
  GLOBAL_ONLY_OPTIONS,
  normalizeRootDir,
  omitUndefinedValues,
  validateOptions,
} from './normalize';
import {normalizeConfigs} from './normalizeConfigs';
import type {ProjectEntry} from './projects';
import {replaceRootDirInPath} from './utils';

/**
 * The configs that Jest runs with.
 *
 * @experimental
 */
export class NormalizedConfig {
  readonly globalConfig: Config.GlobalConfig;
  /**
   * One config for every project, in the order of `RawConfig.projects`, or a
   * single one without projects. A config that lists only itself comes before
   * the projects that are added to it.
   */
  readonly projectConfigs: ReadonlyArray<Config.ProjectConfig>;

  /** @internal */
  constructor(
    globalConfig: Config.GlobalConfig,
    projectConfigs: Array<Config.ProjectConfig>,
  ) {
    this.globalConfig = Object.freeze(copyPlainValues(globalConfig));
    this.projectConfigs = Object.freeze(
      projectConfigs.map(config => Object.freeze(copyPlainValues(config))),
    );
  }
}

const frozenCopy = <T extends object>(value: T): T => {
  const copies = new Map<unknown, unknown>();
  // The options can also be a class instance, which `copyPlainValues` keeps.
  const copy = copyPlainValues({...value}, copies);
  for (const nestedCopy of copies.values()) {
    Object.freeze(nestedCopy);
  }
  return copy;
};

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
   * It is empty if the config lists no projects, or only itself. In the second
   * case, the config stays a project when others are added.
   */
  projects: Array<RawConfig> = [];
  private readonly _configPath: string;
  private readonly _loadedConfig: LoadedConfig;
  private _isValidatedAsProject: boolean;
  private _listsItself = false;
  private _loadedProjects: ReadonlyArray<RawConfig> = [];
  private _projectEntries?: Array<ProjectEntry>;
  private _validatedOptions: RawOptions;
  private readonly _writtenOptions: Readonly<Config.InitialOptions>;

  /** @internal */
  constructor(loadedConfig: LoadedConfig, configPath: string) {
    const options = copyPlainValues(loadedConfig.options);
    delete options.preset;
    delete options.projects;

    this.options = options;
    this._configPath = configPath;
    this._loadedConfig = loadedConfig;
    this._isValidatedAsProject = loadedConfig.isProjectOptions;
    this._validatedOptions = copyPlainValues(options);
    this._writtenOptions = frozenCopy(loadedConfig.writtenOptions);
  }

  /** @internal */
  static fromLoadedConfigs(
    {projects, root}: LoadedConfigs & {root: LoadedConfig},
    configPath: string,
  ): RawConfig {
    const rawConfig = new RawConfig(root, configPath);
    const projectEntries = root.options.projects;
    const isOnlyProject = projects.includes(root);

    if (!isOnlyProject) {
      rawConfig.projects = projects.map(
        project => new RawConfig(project, project.configPath ?? configPath),
      );
    }
    rawConfig._listsItself =
      isOnlyProject &&
      projectEntries !== undefined &&
      projectEntries.length > 0;
    rawConfig._loadedProjects = [...rawConfig.projects];
    rawConfig._projectEntries = projectEntries;

    return rawConfig;
  }

  /**
   * The absolute path of the config file. For a project that is an object in
   * `projects`, it is the file that lists the project.
   */
  get configPath(): string {
    return this._configPath;
  }

  /**
   * The options as they are written in the config file, also `preset` and
   * `projects`, without `overrides`. They are for reading only: `normalize` uses
   * `options`.
   */
  get writtenOptions(): Readonly<Config.InitialOptions> {
    return this._writtenOptions;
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
    return new NormalizedConfig(globalConfig, configs);
  }

  private _getLoadedConfigs(): LoadedConfigs {
    this._checkValues();

    const isLoadedList =
      this.projects.length === this._loadedProjects.length &&
      this.projects.every(
        (project, index) => project === this._loadedProjects[index],
      );
    const listedProjects = this._listsItself
      ? [this, ...this.projects]
      : this.projects;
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
      return project._getLoadedConfig(
        configPath === null || configPath !== root.configPath,
      );
    });
    return {projectEntries, projects, root};
  }

  /** The config as `globalConfig.projects` lists it. */
  private get _entry(): ProjectEntry {
    const {configPath, writtenOptions} = this._loadedConfig;
    return configPath ?? (writtenOptions as Config.InitialProjectOptions);
  }

  private _getLoadedConfig(isProjectOptions: boolean): LoadedConfig {
    const options = omitUndefinedValues(copyPlainValues({...this.options}));
    const hasDeprecationWarnings = this._validateChanges(
      options,
      isProjectOptions,
    );

    if (options.rootDir) {
      const directory = path.dirname(this.configPath);
      options.rootDir = path.resolve(
        directory,
        replaceRootDirInPath(directory, options.rootDir),
      );
    }
    return {
      ...this._loadedConfig,
      hasDeprecationWarnings,
      isProjectOptions,
      options: normalizeRootDir(options),
    };
  }

  // Loading has validated the options of the file, and never validates the ones
  // of a preset.
  private _validateChanges(
    options: RawOptions,
    isProjectOptions: boolean,
  ): boolean {
    const {hasDeprecationWarnings, writtenOptions} = this._loadedConfig;
    const isNewProject = isProjectOptions && !this._isValidatedAsProject;

    const optionsToValidate = Object.fromEntries(
      Object.entries(options).filter(
        ([name, value]) =>
          !isDeepStrictEqual(
            value,
            this._validatedOptions[name as keyof RawOptions],
          ) ||
          (isNewProject &&
            GLOBAL_ONLY_OPTIONS.has(name) &&
            Object.hasOwn(writtenOptions, name)),
      ),
    );
    const result = validateOptions(optionsToValidate, isProjectOptions);

    this._validatedOptions = copyPlainValues(options);
    this._isValidatedAsProject ||= isProjectOptions;
    return hasDeprecationWarnings || result.hasDeprecationWarnings;
  }

  private _checkValues(): void {
    if (!Array.isArray(this.projects)) {
      throw new TypeError(
        `Jest: \`projects\` of a \`RawConfig\` must be an array, but is: ${prettyFormat(this.projects)}`,
      );
    }
    for (const rawConfig of [this, ...this.projects]) {
      if (!(rawConfig instanceof RawConfig)) {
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
      if (rawConfig !== this && rawConfig.projects.length > 0) {
        throw new TypeError(
          'Jest: A project in `projects` of a `RawConfig` has projects of its own, which Jest does not support.',
        );
      }
    }
  }
}
