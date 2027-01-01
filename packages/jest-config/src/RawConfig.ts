/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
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
  /** One config for every project, or a single one without projects. */
  readonly projectConfigs: ReadonlyArray<Config.ProjectConfig>;
};

type RawConfigOrigin = {cwd: string} & (
  {configPath: string; entry: string} | {parentDirectory: string}
);

/**
 * The options of a config file or of an inline project, as they are written.
 *
 * @experimental
 */
export class RawConfig {
  /**
   * The options as they are written, without defaults or the options of a
   * preset. They can be changed, except for `projects`: change the list in
   * `RawConfig.projects` instead.
   */
  config: Config.InitialOptions;
  /**
   * The projects that `config.projects` lists. They can be changed, removed and
   * added. It is empty if `config` lists no projects, or only itself.
   */
  projects: Array<RawConfig>;
  private readonly _listedProjects: ReadonlyArray<string | RawConfig>;
  private readonly _origin: RawConfigOrigin;
  private readonly _writtenProjects: Config.InitialOptions['projects'];

  /** @internal */
  constructor(
    config: Config.InitialOptions,
    origin: RawConfigOrigin,
    listedProjects: ReadonlyArray<string | RawConfig> = [],
  ) {
    this.config = config;
    this.projects = listedProjects.filter(
      project => typeof project !== 'string',
    );
    this._listedProjects = listedProjects;
    this._origin = origin;
    this._writtenProjects = copyPlainValues(config.projects);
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
    this._checkProjects();

    const [root, ...projects] = await Promise.all(
      [this, ...this.projects].map(rawConfig => rawConfig._getOptions()),
    );
    if (this.config.projects === undefined && projects.length === 0) {
      return {root};
    }

    const loadedProjects = this._listedProjects.filter(
      project => typeof project !== 'string',
    );
    const isSameList =
      loadedProjects.length === this.projects.length &&
      loadedProjects.every(
        (project, index) => project === this.projects[index],
      );

    return {
      projectEntries: isSameList
        ? this._listedProjects.map(project =>
            typeof project === 'string'
              ? project
              : projects[this.projects.indexOf(project)].entry,
          )
        : projects.map(({entry}) => entry),
      projects,
      root,
    };
  }

  private async _getOptions(): Promise<LoadedProject> {
    const origin = this._origin;
    const config = copyPlainValues(this.config);

    if ('configPath' in origin) {
      const {configPath, entry} = origin;
      return {config: setRootDir(config, configPath), configPath, entry};
    }
    const options = await readInitialOptions(undefined, {
      packageRootOrConfig: config,
      parentConfigDirname: origin.parentDirectory,
    });
    return {...options, entry: config as Config.InitialProjectOptions};
  }

  private _checkProjects(): void {
    for (const rawConfig of [this, ...this.projects]) {
      if (!(rawConfig instanceof RawConfig)) {
        throw new TypeError(
          `Jest: \`projects\` of a \`RawConfig\` can only have other \`RawConfig\` objects, but has: ${prettyFormat(rawConfig)}`,
        );
      }
      if (
        !isDeepStrictEqual(
          rawConfig.config.projects,
          rawConfig._writtenProjects,
        )
      ) {
        throw new TypeError(
          'Jest: `config.projects` of a `RawConfig` was changed, which has no effect. Change the list in `projects` of the `RawConfig` instead.',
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
  new RawConfig(copyPlainValues(await readConfigFile(configPath)), {
    configPath,
    cwd,
    entry,
  });

export async function loadRawConfig(
  configPath: string,
  cwd: string,
): Promise<RawConfig> {
  const origin = {configPath, cwd, entry: configPath};
  const config = copyPlainValues(await readConfigFile(configPath));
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
    return new RawConfig(config, origin, [onlyEntry]);
  }

  const listedProjects = await Promise.all(
    entries.map(entry => {
      if (typeof entry !== 'string') {
        return new RawConfig(copyPlainValues(entry), {
          cwd,
          parentDirectory: path.dirname(configPath),
        });
      }
      return canBeProject(entry, cwd)
        ? readRawConfig(resolveProject(entry), entry, cwd)
        : entry;
    }),
  );
  return new RawConfig(config, origin, listedProjects);
}
