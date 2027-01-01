/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import type {Config} from '@jest/types';
import {tryRealpath} from 'jest-util';
import {format as prettyFormat} from 'pretty-format';
import copyPlainValues from './copyPlainValues';
import {type ProjectEntry, canBeProject, expandProjects} from './projects';
import {readConfigFile, setRootDir} from './readConfigFileAndSetRootDir';
import resolveConfigPath from './resolveConfigPath';
import {readConfigs, readInitialOptions} from './index';

type LoadedOptions = {
  config: Config.InitialOptions;
  configPath: string | null;
};

type LoadedProject = LoadedOptions & {
  /** The project as `globalConfig.projects` lists it. */
  entry: ProjectEntry;
};

export type LoadedConfigs = {
  root: LoadedOptions;
  /** Without it, the projects of a preset are read from their files. */
  projects?: Array<LoadedProject>;
  /** Also has the files that a glob matches and that are not configs. */
  projectEntries?: Array<ProjectEntry>;
};

export type NormalizedConfig = {
  readonly globalConfig: Config.GlobalConfig;
  /**
   * One config for every project, in the order of `RawConfig.projects`, or a
   * single one without projects. A config that lists only itself comes before
   * the projects that are added to it.
   */
  readonly projectConfigs: ReadonlyArray<Config.ProjectConfig>;
};

type RawOptions = Omit<Config.InitialOptions, 'projects'>;

type RawConfigOrigin = {
  configPath: string;
  cwd: string;
  /** The project as `projects` lists it. An inline project has none. */
  entry?: string;
};

const isObject = (value: unknown) =>
  typeof value === 'object' && value !== null;

// The options can also be a class instance, which `copyPlainValues` keeps.
const copyOptions = (config: Config.InitialOptions): Config.InitialOptions =>
  copyPlainValues(isObject(config) ? {...config} : config);

/**
 * The options of a config file or of an inline project, as they are written.
 *
 * @experimental
 */
export class RawConfig {
  /**
   * The options as they are written, without defaults or the options of a
   * preset. They can be changed. They do not have `projects`, which are in
   * `RawConfig.projects`.
   */
  options: RawOptions;
  /**
   * The projects that the config lists. They can be changed, removed and added. It is empty if the config lists no projects, or only itself. In the
   * second case, the config stays a project when others are added.
   */
  projects: Array<RawConfig>;
  private readonly _listedProjects: ReadonlyArray<string | RawConfig>;
  private readonly _origin: RawConfigOrigin;
  private readonly _writtenProjects: Config.InitialOptions['projects'];

  /** @internal */
  constructor(
    config: Config.InitialOptions,
    origin: RawConfigOrigin,
    listedProjects: ReadonlyArray<string | RawConfig> | 'itself' = [],
  ) {
    // `normalize` rejects a config that is not an object.
    const {projects, ...options} = isObject(config) ? config : {};
    this.options = isObject(config) ? options : config;
    this._listedProjects =
      listedProjects === 'itself' ? [this] : listedProjects;
    this.projects = this._listedProjects.filter(
      project => typeof project !== 'string' && project !== this,
    ) as Array<RawConfig>;
    this._origin = origin;
    this._writtenProjects = projects;
  }

  /**
   * The absolute path of the config file. For a project that is an object in
   * `projects`, it is the file that lists the project.
   */
  get configPath(): string {
    return this._origin.configPath;
  }

  /**
   * Resolves with the configs that Jest would run with. It validates the
   * options, applies presets and fills in the defaults, as in a run.
   *
   * The result does not change when the options change later, and this can be
   * called again after a change.
   */
  async normalize(): Promise<NormalizedConfig> {
    const {cwd} = this._origin;
    const {configs, globalConfig} = await readConfigs({$0: '', _: []}, [cwd], {
      cwd,
      loaded: await this._getLoadedConfigs(),
    });

    return {
      globalConfig: Object.freeze(copyPlainValues(globalConfig)),
      projectConfigs: Object.freeze(
        configs.map(config => Object.freeze(copyPlainValues(config))),
      ),
    };
  }

  private async _getLoadedConfigs(): Promise<LoadedConfigs> {
    this._checkValues();

    const isListed = this._listedProjects.includes(this);
    const listed = this._listedProjects.filter(
      project => typeof project !== 'string',
    );
    const projects = isListed ? [this, ...this.projects] : [...this.projects];
    const isSameList =
      listed.length === projects.length &&
      listed.every((project, index) => project === projects[index]);
    const listsProjects =
      this._writtenProjects !== undefined || projects.length > 0;

    const loadedConfigs = new Map(
      await Promise.all(
        [...new Set([this, ...projects])].map(
          async rawConfig =>
            [
              rawConfig,
              await rawConfig._getOptions(
                !isSameList && rawConfig === this
                  ? []
                  : rawConfig._writtenProjects,
              ),
            ] as const,
        ),
      ),
    );
    const root = loadedConfigs.get(this)!;
    if (!listsProjects) {
      return {root};
    }

    return {
      projectEntries: (isSameList ? this._listedProjects : projects).map(
        project =>
          typeof project === 'string'
            ? project
            : loadedConfigs.get(project)!.entry,
      ),
      projects: projects.map(project => loadedConfigs.get(project)!),
      root,
    };
  }

  private async _getOptions(
    projects: Config.InitialOptions['projects'],
  ): Promise<LoadedProject> {
    const {configPath, entry} = this._origin;
    // `projects` of the config file are still validated.
    const config = copyOptions(
      projects === undefined ? this.options : {...this.options, projects},
    );

    if (entry !== undefined) {
      return {config: setRootDir(config, configPath), configPath, entry};
    }
    const options = await readInitialOptions(undefined, {
      packageRootOrConfig: config,
      parentConfigDirname: path.dirname(configPath),
    });
    return {...options, entry: config as Config.InitialProjectOptions};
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
      if (!isObject(rawConfig.options)) {
        throw new TypeError(
          `Jest: \`options\` of a \`RawConfig\` must be an object, but is: ${prettyFormat(rawConfig.options)}`,
        );
      }
      if ((rawConfig.options as Config.InitialOptions).projects !== undefined) {
        throw new TypeError(
          'Jest: `options` of a `RawConfig` cannot have `projects`. Change the list in `projects` of the `RawConfig` instead.',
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

const readRawConfig = async (
  configPath: string,
  entry: string,
  cwd: string,
): Promise<RawConfig> =>
  new RawConfig(copyOptions(await readConfigFile(configPath)), {
    configPath,
    cwd,
    entry,
  });

export async function loadRawConfig(
  configPath: string,
  cwd: string,
): Promise<RawConfig> {
  const origin = {configPath, cwd, entry: configPath};
  const config = copyOptions(await readConfigFile(configPath));
  const {rootDir} = setRootDir(config, configPath);

  // The validation in `normalize` reports a wrong type.
  if (!Array.isArray(config.projects)) {
    return new RawConfig(config, origin);
  }

  const entries = expandProjects(
    config.projects,
    tryRealpath(path.resolve(rootDir!)),
    cwd,
  );
  const firstIsCwd = entries[0] === cwd;
  const resolveProject = (entry: string) =>
    resolveConfigPath(entry, cwd, firstIsCwd);

  const [onlyEntry] = entries;
  const listsOnlyItself =
    entries.length === 1 &&
    typeof onlyEntry === 'string' &&
    canBeProject(onlyEntry, cwd) &&
    (firstIsCwd || resolveProject(onlyEntry) === configPath);
  if (listsOnlyItself) {
    return new RawConfig(config, {...origin, entry: onlyEntry}, 'itself');
  }

  const listedProjects = await Promise.all(
    entries.map(entry => {
      if (typeof entry !== 'string') {
        return new RawConfig(copyOptions(entry), {
          configPath,
          cwd,
        });
      }
      return canBeProject(entry, cwd)
        ? readRawConfig(resolveProject(entry), entry, cwd)
        : entry;
    }),
  );
  return new RawConfig(config, origin, listedProjects);
}
