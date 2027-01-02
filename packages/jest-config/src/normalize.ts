/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createHash} from 'node:crypto';
import {totalmem} from 'node:os';
import * as path from 'node:path';
import chalk from 'chalk';
import merge from 'deepmerge';
import {statSync} from 'graceful-fs';
import {TestPathPatterns} from '@jest/pattern';
import type {Config} from '@jest/types';
import {escapePathForRegex, replacePathSepForRegex} from 'jest-regex-util';
import Resolver, {
  preloadResolver,
  resolveRunner,
  resolveSequencer,
  resolveTestEnvironment,
  resolveWatchPlugin,
} from 'jest-resolve';
import {
  globsToMatcher,
  replacePathSepForGlob,
  requireOrImportModule,
  tryRealpath,
} from 'jest-util';
import {
  ValidationError,
  type ValidationOptions,
  createDidYouMeanMessage,
  format,
  logValidationWarning,
  validate,
} from 'jest-validate';
import {format as prettyFormat} from 'pretty-format';
import DEFAULT_CONFIG from './Defaults';
import DEPRECATED_CONFIG from './Deprecated';
import {validateReporters} from './ReporterValidationErrors';
import {
  initialOptions as VALID_CONFIG,
  initialProjectOptions as VALID_PROJECT_CONFIG,
} from './ValidConfig';
import {getDisplayNameColor} from './color';
import {DEFAULT_JS_PATTERN} from './constants';
import getMaxWorkers from './getMaxWorkers';
import {parseShardPair} from './parseShardPair';
import {expandProjects} from './projects';
import setFromArgv from './setFromArgv';
import stringToBytes from './stringToBytes';
import {
  BULLET,
  DOCUMENTATION_NOTE,
  _replaceRootDirTags,
  escapeGlobCharacters,
  replaceRootDirInPath,
  resolve,
} from './utils';

const ERROR = `${BULLET}Validation Error`;
const PRESET_EXTENSIONS = ['.json', '.js', '.cjs', '.mjs'];
const PRESET_NAME = 'jest-preset';

export const GLOBAL_ONLY_OPTIONS = new Set(
  Object.keys(VALID_CONFIG).filter(
    key => !Object.hasOwn(VALID_PROJECT_CONFIG, key),
  ),
);

const unknownProjectOption = (
  config: Record<string, unknown>,
  exampleConfig: Record<string, unknown>,
  option: string,
  options: ValidationOptions,
  path?: Array<string>,
): void => {
  const warningTitle =
    (options.title && options.title.warning) ?? 'Validation Warning';
  const optionPath = path && path.length > 0 ? `${path.join('.')}.` : '';
  if ((!path || path.length === 0) && GLOBAL_ONLY_OPTIONS.has(option)) {
    logValidationWarning(
      warningTitle,
      `  Option ${chalk.bold(
        `"${optionPath}${option}"`,
      )} is not supported in an individual project configuration.\n  Move it to the root configuration.`,
      options.comment,
    );
  } else {
    const didYouMean = createDidYouMeanMessage(
      option,
      Object.keys(exampleConfig),
    );
    logValidationWarning(
      warningTitle,
      `  Unknown option ${chalk.bold(
        `"${optionPath}${option}"`,
      )} with value ${chalk.bold(format(config[option]))} was found.${
        didYouMean && ` ${didYouMean}`
      }\n  This is probably a typing mistake. Fixing it will remove this message.`,
      options.comment,
    );
  }
};

export type AllOptions = Config.ProjectConfig & Config.GlobalConfig;

const createConfigError = (message: string) =>
  new ValidationError(ERROR, message, DOCUMENTATION_NOTE);

// `jest-cli` checks the flags, but only the config knows its own `watchAll`.
function verifyWatchAllConflicts(
  options: Config.InitialOptions,
  argv: Config.Argv,
) {
  // `watch` wins when both are set.
  if (!options.watchAll || options.watch) {
    return;
  }

  const source = argv.watchAll
    ? ''
    : `\n\n  ${chalk.bold('watchAll')} is set in the Jest config.`;

  for (const key of [
    'onlyChanged',
    'lastCommit',
    'changedFilesWithAncestor',
    'changedSince',
  ]) {
    if (argv[key]) {
      throw createConfigError(
        `  Both --${key} and --watchAll were specified, but cannot be used ` +
          'together. Try the --watch option which reruns only tests ' +
          `related to changed files.${source}`,
      );
    }
  }

  if (argv.onlyFailures) {
    throw createConfigError(
      `  Both --onlyFailures and --watchAll were specified, only one is allowed.${source}`,
    );
  }
}

// we wanna avoid webpack trying to be clever
const requireResolve = (module: string) => require.resolve(module);

function verifyDirectoryExists(path: string, key: string) {
  try {
    const rootStat = statSync(path);

    if (!rootStat.isDirectory()) {
      throw createConfigError(
        `  ${chalk.bold(path)} in the ${chalk.bold(
          key,
        )} option is not a directory.`,
      );
    }
  } catch (error: any) {
    if (error instanceof ValidationError) {
      throw error;
    }

    if (error.code === 'ENOENT') {
      throw createConfigError(
        `  Directory ${chalk.bold(path)} in the ${chalk.bold(
          key,
        )} option was not found.`,
      );
    }

    // Not sure in which cases `statSync` can throw, so let's just show the underlying error to the user
    throw createConfigError(
      `  Got an error trying to find ${chalk.bold(path)} in the ${chalk.bold(
        key,
      )} option.\n\n  Error was: ${error.message}`,
    );
  }
}

const COVERAGE_METRICS = ['branches', 'functions', 'lines', 'statements'];

function validateCoverageThreshold(
  coverageThreshold: NonNullable<Config.InitialOptions['coverageThreshold']>,
) {
  for (const [group, thresholds] of Object.entries(coverageThreshold)) {
    const groupName = chalk.bold(`coverageThreshold["${group}"]`);

    if (
      typeof thresholds !== 'object' ||
      thresholds === null ||
      Array.isArray(thresholds)
    ) {
      const example = COVERAGE_METRICS.includes(group)
        ? {global: {[group]: 80}}
        : {[group]: {lines: 80}};
      throw createConfigError(
        `  Option ${groupName} must be an object, for example:\n\n` +
          `    ${JSON.stringify({coverageThreshold: example})}`,
      );
    }

    for (const [metric, threshold] of Object.entries(thresholds)) {
      if (!COVERAGE_METRICS.includes(metric)) {
        const didYouMean = createDidYouMeanMessage(metric, COVERAGE_METRICS);
        throw createConfigError(
          `  Option ${groupName} has an unknown metric ${chalk.bold(
            `"${metric}"`,
          )}.${didYouMean && ` ${didYouMean}`}\n` +
            `  The metrics are ${COVERAGE_METRICS.join(', ')}.`,
        );
      }

      // `!(threshold <= 100)` is also true for `NaN`.
      if (
        threshold !== undefined &&
        (typeof threshold !== 'number' || !(threshold <= 100))
      ) {
        throw createConfigError(
          `  Option ${groupName} must set ${chalk.bold(
            metric,
          )} to a percentage up to 100, or to a negative number for the most uncovered ${metric} to allow, but got ${chalk.bold(
            format(threshold),
          )}.`,
        );
      }
    }
  }
}

export function omitUndefinedValues<T extends object>(config: T): T {
  return Object.fromEntries(
    Object.entries(config).filter(([, value]) => value !== undefined),
  ) as T;
}

const mergeOptionWithPreset = <T extends 'moduleNameMapper' | 'transform'>(
  options: Config.InitialOptions,
  preset: Config.InitialOptions,
  optionName: T,
) => {
  if (options[optionName] && preset[optionName]) {
    options[optionName] = {
      ...options[optionName],
      ...preset[optionName],
      ...options[optionName],
    };
  }
};

const mergeGlobalsWithPreset = (
  options: Config.InitialOptions,
  preset: Config.InitialOptions,
) => {
  if (options.globals && preset.globals) {
    options.globals = merge(preset.globals, options.globals);
  }
};

const RECURSIVE_DENYLIST = [
  'globals',
  'moduleNameMapper',
  'testEnvironmentOptions',
  'transform',
];

// These add to the preset's value instead of replacing it.
const OPTIONS_MERGED_WITH_PRESET = new Set([
  'globals',
  'moduleNameMapper',
  'modulePathIgnorePatterns',
  'setupFiles',
  'setupFilesAfterEnv',
  'transform',
]);

// The `id` and the options that the config replaces don't matter, and only the
// author of the preset can do something about unknown ones.
const validatePreset = (
  preset: Config.InitialOptions,
  presetPath: string,
  options: Config.InitialOptions,
) => {
  const usedOptions = Object.fromEntries(
    Object.entries(omitUndefinedValues(preset)).filter(
      ([key]) =>
        key !== 'id' &&
        (OPTIONS_MERGED_WITH_PRESET.has(key) ||
          options[key as keyof Config.InitialOptions] === undefined),
    ),
  );
  validate(usedOptions, {
    comment: `  This option is set by the preset ${chalk.bold(presetPath)}.\n\n${DOCUMENTATION_NOTE}`,
    exampleConfig: VALID_CONFIG,
    recursiveDenylist: ['coverageThreshold', ...RECURSIVE_DENYLIST],
    unknown: () => undefined,
  });
};

const setupPreset = async (
  options: Config.InitialOptionsWithRootDir,
  optionsPreset: string,
): Promise<Config.InitialOptionsWithRootDir> => {
  let preset: Config.InitialOptions;
  const presetPath = replaceRootDirInPath(options.rootDir, optionsPreset);
  const presetModule = Resolver.findNodeModule(
    presetPath.startsWith('.') || path.isAbsolute(presetPath)
      ? presetPath
      : `${presetPath}/${PRESET_NAME}`,
    {
      basedir: options.rootDir,
      extensions: PRESET_EXTENSIONS,
    },
  );

  try {
    if (!presetModule) {
      throw new Error(`Cannot find module '${presetPath}'`);
    }

    // Force re-evaluation to support multiple projects
    try {
      delete require.cache[require.resolve(presetModule)];
    } catch {}

    preset = await requireOrImportModule(presetModule);
  } catch (error: any) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw createConfigError(
        `  Preset ${chalk.bold(presetPath)} is invalid:\n\n  ${
          error.message
        }\n  ${error.stack}`,
      );
    }

    if (error.message.includes('Cannot find module')) {
      if (error.message.includes(presetPath)) {
        const preset = Resolver.findNodeModule(presetPath, {
          basedir: options.rootDir,
        });

        if (preset) {
          throw createConfigError(
            `  Module ${chalk.bold(
              presetPath,
            )} should have "jest-preset.js" or "jest-preset.json" file at the root.`,
          );
        }
        throw createConfigError(
          `  Preset ${chalk.bold(
            presetPath,
          )} not found relative to rootDir ${chalk.bold(options.rootDir)}.`,
        );
      }
      throw createConfigError(
        `  Missing dependency in ${chalk.bold(presetPath)}:\n\n  ${
          error.message
        }\n  ${error.stack}`,
      );
    }

    throw createConfigError(
      `  An unknown error occurred in ${chalk.bold(presetPath)}:\n\n  ${
        error.message
      }\n  ${error.stack}`,
    );
  }

  if (typeof preset !== 'object' || preset === null || Array.isArray(preset)) {
    throw createConfigError(
      `  Preset ${chalk.bold(presetPath)} must export an object with options.`,
    );
  }
  validatePreset(preset, presetPath, options);

  if (options.setupFiles || preset.setupFiles) {
    options.setupFiles = [
      ...(preset.setupFiles || []),
      ...(options.setupFiles || []),
    ];
  }
  if (options.setupFilesAfterEnv) {
    options.setupFilesAfterEnv = [
      ...(preset.setupFilesAfterEnv || []),
      ...options.setupFilesAfterEnv,
    ];
  }
  if (options.modulePathIgnorePatterns && preset.modulePathIgnorePatterns) {
    options.modulePathIgnorePatterns = [
      ...preset.modulePathIgnorePatterns,
      ...options.modulePathIgnorePatterns,
    ];
  }
  mergeOptionWithPreset(options, preset, 'moduleNameMapper');
  mergeOptionWithPreset(options, preset, 'transform');
  mergeGlobalsWithPreset(options, preset);

  const presetOptions = omitUndefinedValues(preset);
  // Several configs can use one preset, so its `id` cannot identify a config.
  delete presetOptions.id;

  return {...presetOptions, ...options};
};

const setupBabelJest = (options: Config.InitialOptionsWithRootDir) => {
  if (options.transform) {
    const transform = {...options.transform};
    const customJSPattern = Object.keys(transform).find(pattern => {
      const regex = new RegExp(pattern);
      return regex.test('a.js') || regex.test('a.jsx');
    });
    const customTSPattern = Object.keys(transform).find(pattern => {
      const regex = new RegExp(pattern);
      return regex.test('a.ts') || regex.test('a.tsx');
    });

    for (const pattern of [customJSPattern, customTSPattern]) {
      if (!pattern) {
        continue;
      }

      const customTransformer = transform[pattern];
      if (Array.isArray(customTransformer)) {
        if (customTransformer[0] === 'babel-jest') {
          transform[pattern] = [
            require.resolve('babel-jest'),
            customTransformer[1],
          ];
        }
      } else if (customTransformer === 'babel-jest') {
        transform[pattern] = require.resolve('babel-jest');
      }
    }

    options.transform = transform;
  } else {
    options.transform = {
      [DEFAULT_JS_PATTERN]: require.resolve('babel-jest'),
    };
  }
};

const normalizeCollectCoverageFrom = (
  options: Config.InitialOptions &
    Required<Pick<Config.InitialOptions, 'collectCoverageFrom'>>,
  key: keyof Pick<Config.InitialOptions, 'collectCoverageFrom'>,
) => {
  const initialCollectCoverageFrom = options[key];
  let value: Array<string> | undefined;
  if (!initialCollectCoverageFrom) {
    value = [];
  }

  if (Array.isArray(initialCollectCoverageFrom)) {
    value = initialCollectCoverageFrom;
  } else {
    try {
      value = JSON.parse(initialCollectCoverageFrom);
    } catch {}

    if (options[key] && !Array.isArray(value)) {
      value = [initialCollectCoverageFrom];
    }
  }

  if (value) {
    value = value.map(filePath =>
      filePath.replace(/^(!?)(<rootDir>\/)(.*)/, '$1$3'),
    );
  }

  return value;
};

const normalizeTestMatch = (rootDir: string, patterns: Array<string>) => {
  // Windows path resolution treats glob escapes as separators. Keep the drive
  // or UNC share intact and resolve only the part below it with POSIX rules.
  const {root} = path.parse(rootDir);
  const escapeDirectory = (dir: string) =>
    escapeGlobCharacters(dir.replaceAll(path.sep, '/'));
  const prefix = escapeDirectory(root);
  const directory = escapeDirectory(rootDir.slice(root.length));

  return patterns.map(pattern => {
    const rootTag = /^(!*)<rootDir>/.exec(pattern);
    if (!rootTag) {
      return replacePathSepForGlob(pattern);
    }

    const [tag, negation] = rootTag;
    const suffix = pattern.slice(tag.length);
    // A Windows separator before . or .. is not an escaped dot in a glob.
    const glob = replacePathSepForGlob(
      path.sep === '\\'
        ? suffix.replaceAll(/\\(?=\.{1,2}(?:[\\/]|$))/g, '/')
        : suffix,
    );
    const resolved = path.posix.resolve('/', directory, `./${glob}`);
    return negation + prefix + resolved.slice(1);
  });
};

const normalizeUnmockedModulePathPatterns = (
  options: Config.InitialOptionsWithRootDir,
  key: keyof Pick<
    Config.InitialOptions,
    | 'coveragePathIgnorePatterns'
    | 'modulePathIgnorePatterns'
    | 'testPathIgnorePatterns'
    | 'transformIgnorePatterns'
    | 'watchPathIgnorePatterns'
    | 'unmockedModulePathPatterns'
  >,
) =>
  // Normalize separators before inserting the already escaped path. A callback
  // keeps replacement tokens like $& in directory names literal.
  options[key]!.map(pattern =>
    replacePathSepForRegex(pattern).replaceAll('<rootDir>', () =>
      escapePathForRegex(options.rootDir),
    ),
  );

const normalizeMissingOptions = (
  options: Config.InitialOptionsWithRootDir,
  configPath: string | null | undefined,
  projectIndex: number,
): Config.InitialOptionsWithRootDir => {
  if (!options.id) {
    options.id = createHash('sha1')
      .update(options.rootDir)
      // In case we load config from some path that has the same root dir
      .update(configPath || '')
      .update(String(projectIndex))
      .digest('hex')
      .slice(0, 32);
  }

  if (!options.setupFiles) {
    options.setupFiles = [];
  }

  return options;
};

export const normalizeRootDir = (
  options: Config.InitialOptions,
  cwd?: string,
): Config.InitialOptionsWithRootDir => {
  // Assert that there *is* a rootDir
  if (!options.rootDir) {
    throw createConfigError(
      `  Configuration option ${chalk.bold('rootDir')} must be specified.`,
    );
  }
  options.rootDir =
    cwd === undefined
      ? path.normalize(options.rootDir)
      : path.resolve(cwd, options.rootDir);

  try {
    // try to resolve windows short paths, ignoring errors (permission errors, mostly)
    options.rootDir = tryRealpath(options.rootDir);
  } catch {
    // ignored
  }

  verifyDirectoryExists(options.rootDir, 'rootDir');

  return {
    ...options,
    rootDir: options.rootDir,
  };
};

const normalizeReporters = ({
  reporters,
  rootDir,
}: Config.InitialOptionsWithRootDir):
  Array<Config.ReporterConfig> | undefined => {
  if (!reporters || !Array.isArray(reporters)) {
    return undefined;
  }

  validateReporters(reporters);

  return reporters.map(reporterConfig => {
    const normalizedReporterConfig: Config.ReporterConfig =
      typeof reporterConfig === 'string'
        ? // if reporter config is a string, we wrap it in an array
          // and pass an empty object for options argument, to normalize
          // the shape.
          [reporterConfig, {}]
        : reporterConfig;

    const reporterPath = replaceRootDirInPath(
      rootDir,
      normalizedReporterConfig[0],
    );

    if (
      !['agent', 'default', 'github-actions', 'summary'].includes(reporterPath)
    ) {
      const reporter = Resolver.findNodeModule(reporterPath, {
        basedir: rootDir,
      });
      if (!reporter) {
        throw new Resolver.ModuleNotFoundError(
          'Could not resolve a module for a custom reporter.\n' +
            `  Module name: ${reporterPath}`,
        );
      }
      return [reporter, normalizedReporterConfig[1]];
    }
    return normalizedReporterConfig;
  });
};

const buildTestPathPatterns = (
  argv: Config.Argv,
  argsArePaths: boolean | undefined,
): TestPathPatterns => {
  const patterns = [];

  if (argv._) {
    patterns.push(...argv._.map(x => x.toString()));
  }
  if (argv.testPathPatterns) {
    patterns.push(...argv.testPathPatterns);
  }

  const testPathPatterns = new TestPathPatterns(patterns);

  if (!testPathPatterns.isValid()) {
    // A path such as `a[.test.js` can be an invalid pattern. Jest doesn't use
    // the patterns when it gets paths.
    if (argsArePaths && argv._?.length > 0) {
      return new TestPathPatterns([]);
    }

    throw createConfigError(
      `  Test path patterns must be valid regular expressions, but received: ${chalk.bold(testPathPatterns.toPretty())}\n\n` +
        `  To use a glob, pass it to ${chalk.bold('--testMatch')}. It has to match the absolute path, so start it with ${chalk.bold('**/')} or ${chalk.bold('<rootDir>/')}.\n` +
        '  To match special characters literally, add a backslash before them.',
    );
  }

  return testPathPatterns;
};

function printConfig(opts: Array<string>) {
  const string = opts.map(ext => `'${ext}'`).join(', ');

  return chalk.bold(`extensionsToTreatAsEsm: [${string}]`);
}

function validateExtensionsToTreatAsEsm(
  extensionsToTreatAsEsm: Config.InitialOptions['extensionsToTreatAsEsm'],
) {
  if (!extensionsToTreatAsEsm || extensionsToTreatAsEsm.length === 0) {
    return;
  }

  const extensionWithoutDot = extensionsToTreatAsEsm.some(
    ext => !ext.startsWith('.'),
  );

  if (extensionWithoutDot) {
    throw createConfigError(
      `  Option: ${printConfig(
        extensionsToTreatAsEsm,
      )} includes a string that does not start with a period (${chalk.bold(
        '.',
      )}).
  Please change your configuration to ${printConfig(
    extensionsToTreatAsEsm.map(ext => (ext.startsWith('.') ? ext : `.${ext}`)),
  )}.`,
    );
  }

  if (extensionsToTreatAsEsm.includes('.js')) {
    throw createConfigError(
      `  Option: ${printConfig(extensionsToTreatAsEsm)} includes ${chalk.bold(
        "'.js'",
      )} which is always inferred based on ${chalk.bold(
        'type',
      )} in its nearest ${chalk.bold('package.json')}.`,
    );
  }

  for (const commonjsExtension of ['.cjs', '.cts']) {
    if (extensionsToTreatAsEsm.includes(commonjsExtension)) {
      throw createConfigError(
        `  Option: ${printConfig(extensionsToTreatAsEsm)} includes ${chalk.bold(
          `'${commonjsExtension}'`,
        )} which is always treated as CommonJS.`,
      );
    }
  }

  if (extensionsToTreatAsEsm.includes('.mjs')) {
    throw createConfigError(
      `  Option: ${printConfig(extensionsToTreatAsEsm)} includes ${chalk.bold(
        "'.mjs'",
      )} which is always treated as an ECMAScript Module.`,
    );
  }
}

export const validateOptions = (
  options: Config.InitialOptions,
  isProjectOptions?: boolean,
): {hasDeprecationWarnings: boolean} =>
  validate(options, {
    comment: DOCUMENTATION_NOTE,
    deprecatedConfig: DEPRECATED_CONFIG,
    exampleConfig: isProjectOptions ? VALID_PROJECT_CONFIG : VALID_CONFIG,
    recursiveDenylist: [
      // 'coverageThreshold' allows to use 'global' and glob strings on the same
      // level, there's currently no way we can deal with such config. Denying
      // it in a project config would swallow the global-only warning instead.
      ...(isProjectOptions ? [] : ['coverageThreshold']),
      ...RECURSIVE_DENYLIST,
    ],
    ...(isProjectOptions && {unknown: unknownProjectOption}),
  });

export type LoadedOptions = {
  /** The current directory, which a config file can change. */
  cwd?: string;
  hasDeprecationWarnings: boolean;
  options: Config.InitialOptionsWithRootDir;
};

const getCurrentDirectory = (cwd?: string) => {
  try {
    // try to resolve windows short paths, ignoring errors (permission errors, mostly)
    return tryRealpath(cwd ?? process.cwd());
  } catch {
    return undefined;
  }
};

/**
 * Validates the options as written, and applies `overrides`, the flags in `argv`
 * and the preset, in this order. The result is still in the shape of a config
 * file, except that `rootDir` is an absolute path to a directory that exists,
 * and that the globs in `projects` are expanded.
 */
export async function loadOptions(
  initialOptions: Config.InitialOptions,
  argv: Config.Argv,
  isProjectOptions?: boolean,
  cwd?: string,
  overrides: Config.InitialOptions = {},
): Promise<LoadedOptions> {
  const {hasDeprecationWarnings} = validateOptions(
    initialOptions,
    isProjectOptions,
  );

  let options = normalizeRootDir(
    omitUndefinedValues(
      setFromArgv(initialOptions, argv, omitUndefinedValues(overrides)),
    ),
    cwd,
  );

  if (options.preset) {
    options = await setupPreset(options, options.preset);
  }

  // Only the global config lists projects, and expanding their globs for every
  // project would repeat that work.
  if (!isProjectOptions && options.projects) {
    options.projects = expandProjects(
      options.projects,
      options.rootDir,
      cwd,
    ) as Config.InitialOptions['projects'];
  }

  return {cwd: getCurrentDirectory(cwd), hasDeprecationWarnings, options};
}

/**
 * Brings loaded options into the shape that a run uses: defaults, absolute
 * paths and resolved modules.
 */
export async function normalizeOptions(
  loaded: LoadedOptions,
  argv: Config.Argv,
  configPath: string | null | undefined,
  projectIndex: number,
  isProjectOptions?: boolean,
): Promise<AllOptions> {
  const options = normalizeMissingOptions(
    {...loaded.options},
    configPath,
    projectIndex,
  );

  if (options.listTests || argv.collectTests) {
    options.watch = false;
    options.watchAll = false;
  }

  if (!isProjectOptions) {
    verifyWatchAllConflicts(options, argv);
  }

  if (!options.setupFilesAfterEnv) {
    options.setupFilesAfterEnv = [];
  }

  options.testEnvironment = resolveTestEnvironment({
    requireResolveFunction: requireResolve,
    rootDir: options.rootDir,
    testEnvironment:
      options.testEnvironment ||
      require.resolve(DEFAULT_CONFIG.testEnvironment),
  });

  if (!options.roots) {
    options.roots = [options.rootDir];
  }

  if (
    !options.testRunner ||
    options.testRunner === 'circus' ||
    options.testRunner === 'jest-circus' ||
    options.testRunner === 'jest-circus/runner'
  ) {
    options.testRunner = require.resolve('jest-circus/runner');
  } else if (options.testRunner === 'jasmine2') {
    try {
      options.testRunner = require.resolve('jest-jasmine2');
    } catch (error: any) {
      if (error.code === 'MODULE_NOT_FOUND') {
        throw createConfigError(
          'jest-jasmine is no longer shipped by default with Jest, you need to install it explicitly or provide an absolute path to Jest',
        );
      }

      throw error;
    }
  }

  if (!options.coverageDirectory) {
    options.coverageDirectory = path.resolve(options.rootDir, 'coverage');
  }

  setupBabelJest(options);
  // TODO: Type this properly
  const newOptions = {
    ...DEFAULT_CONFIG,
  } as unknown as AllOptions;

  if (options.resolver) {
    newOptions.resolver = resolve(null, {
      filePath: options.resolver,
      key: 'resolver',
      rootDir: options.rootDir,
    });
    // Resolution itself is synchronous, so the resolver has to be in memory
    // before it starts. This is the only place it can be awaited.
    await preloadResolver(newOptions.resolver);
  }

  validateExtensionsToTreatAsEsm(options.extensionsToTreatAsEsm);

  if (options.watchman == null) {
    options.watchman = DEFAULT_CONFIG.watchman;
  }

  const optionKeys = Object.keys(options) as Array<keyof Config.InitialOptions>;

  optionKeys.reduce((newOptions, key: keyof Config.InitialOptions) => {
    // The resolver has been resolved separately; skip it
    if (key === 'resolver' || options[key] === undefined) {
      return newOptions;
    }

    // This is cheating, because it claims that all keys of InitialOptions are Required.
    // We only really know it's Required for oldOptions[key], not for oldOptions.someOtherKey,
    // so oldOptions[key] is the only way it should be used.
    const oldOptions = options as Config.InitialOptions &
      Required<Pick<Config.InitialOptions, typeof key>>;
    let value;
    switch (key) {
      case 'setupFiles':
      case 'setupFilesAfterEnv':
      case 'snapshotSerializers': {
        const option = oldOptions[key];
        value =
          option &&
          option.map(filePath =>
            resolve(newOptions.resolver, {
              filePath,
              key,
              rootDir: options.rootDir,
            }),
          );
        break;
      }
      case 'modulePaths':
      case 'roots': {
        const option = oldOptions[key];
        value =
          option &&
          option.map(filePath =>
            path.resolve(
              options.rootDir,
              replaceRootDirInPath(options.rootDir, filePath),
            ),
          );
        break;
      }
      case 'collectCoverageFrom':
        value = normalizeCollectCoverageFrom(oldOptions, key);
        break;
      case 'cacheDirectory':
      case 'coverageDirectory': {
        const option = oldOptions[key];
        value =
          option &&
          path.resolve(
            options.rootDir,
            replaceRootDirInPath(options.rootDir, option),
          );
        break;
      }
      case 'dependencyExtractor':
      case 'globalSetup':
      case 'globalTeardown':
      case 'runtime':
      case 'snapshotResolver':
      case 'testResultsProcessor':
      case 'testRunner':
      case 'filter': {
        const option = oldOptions[key];
        value =
          option &&
          resolve(newOptions.resolver, {
            filePath: option,
            key,
            rootDir: options.rootDir,
          });
        break;
      }
      case 'runner': {
        const option = oldOptions[key];
        let runnerPath: string | undefined;
        if (Array.isArray(option)) {
          if (typeof option[0] !== 'string' || option[0].length === 0) {
            throw createConfigError(
              '  Runner must be a string or a tuple [string, object].\n' +
                '  Configuration Documentation:\n' +
                '  https://jestjs.io/docs/configuration#runner-string--string-object',
            );
          }
          runnerPath = option[0];
          const runnerOptions = option[1];
          if (
            runnerOptions != null &&
            (typeof runnerOptions !== 'object' ||
              Array.isArray(runnerOptions) ||
              Object.getPrototypeOf(runnerOptions) !== Object.prototype)
          ) {
            throw createConfigError(
              '  Runner options must be a plain object.\n' +
                '  Configuration Documentation:\n' +
                '  https://jestjs.io/docs/configuration#runner-string--string-object',
            );
          }
          newOptions.runnerOptions =
            (runnerOptions as Record<string, unknown>) ?? {};
        } else {
          runnerPath = option;
          newOptions.runnerOptions = {};
        }
        value =
          runnerPath &&
          resolveRunner(newOptions.resolver, {
            filePath: runnerPath,
            requireResolveFunction: requireResolve,
            rootDir: options.rootDir,
          });
        break;
      }
      case 'prettierPath': {
        // We only want this to throw if "prettierPath" is explicitly passed
        // from config or CLI, and the requested path isn't found. Otherwise we
        // set it to null and throw an error lazily when it is used.

        const option = oldOptions[key];

        value =
          option &&
          resolve(newOptions.resolver, {
            filePath: option,
            key,
            optional: option === DEFAULT_CONFIG[key],
            rootDir: options.rootDir,
          });
        break;
      }
      case 'moduleNameMapper':
        const moduleNameMapper = oldOptions[key];
        value =
          moduleNameMapper &&
          Object.entries(moduleNameMapper).map(
            ([regex, item]) =>
              item && [regex, _replaceRootDirTags(options.rootDir, item)],
          );
        break;
      case 'transform':
        const transform = oldOptions[key];
        value =
          transform &&
          Object.entries(transform).map(([regex, transformElement]) => {
            return [
              regex,
              resolve(newOptions.resolver, {
                filePath: Array.isArray(transformElement)
                  ? transformElement[0]
                  : transformElement,
                key,
                rootDir: options.rootDir,
              }),
              Array.isArray(transformElement) ? transformElement[1] : {},
            ];
          });
        break;
      case 'reporters':
        value = normalizeReporters(oldOptions);
        break;
      case 'coveragePathIgnorePatterns':
      case 'modulePathIgnorePatterns':
      case 'testPathIgnorePatterns':
      case 'transformIgnorePatterns':
      case 'watchPathIgnorePatterns':
      case 'unmockedModulePathPatterns':
        value = normalizeUnmockedModulePathPatterns(oldOptions, key);
        break;
      case 'haste':
        value = {...DEFAULT_CONFIG.haste, ...oldOptions[key]};
        if (value.hasteImplModulePath != null) {
          const resolvedHasteImpl = resolve(newOptions.resolver, {
            filePath: replaceRootDirInPath(
              options.rootDir,
              value.hasteImplModulePath,
            ),
            key: 'haste.hasteImplModulePath',
            rootDir: options.rootDir,
          });

          value.hasteImplModulePath = resolvedHasteImpl || undefined;
        }
        break;
      case 'projects':
        value = isProjectOptions ? undefined : oldOptions[key] || [];
        break;
      case 'moduleDirectories':
      case 'testMatch': {
        const option = oldOptions[key];
        if (option == null) {
          value = key === 'testMatch' ? DEFAULT_CONFIG.testMatch : option;
          break;
        }
        const patterns = Array.isArray(option) ? option : [option];
        value =
          key === 'testMatch'
            ? normalizeTestMatch(options.rootDir, patterns)
            : patterns.map(directory =>
                replaceRootDirInPath(
                  options.rootDir,
                  replacePathSepForGlob(directory),
                ).replaceAll(path.sep, '/'),
              );
        break;
      }
      case 'testRegex': {
        const option = oldOptions[key];
        value = option
          ? (Array.isArray(option) ? option : [option]).map(
              replacePathSepForRegex,
            )
          : [];
        break;
      }
      case 'moduleFileExtensions': {
        value = oldOptions[key];

        if (
          Array.isArray(value) && // If it's the wrong type, it can throw at a later time
          (options.runner === undefined ||
            options.runner === DEFAULT_CONFIG.runner) && // Only require 'js' for the default jest-runner
          !value.includes('js')
        ) {
          const errorMessage =
            "  moduleFileExtensions must include 'js':\n" +
            '  but instead received:\n' +
            `    ${chalk.bold.red(JSON.stringify(value))}`;

          // If `js` is not included, any dependency Jest itself injects into
          // the environment, like jasmine or sourcemap-support, will need to
          // `require` its modules with a file extension. This is not plausible
          // in the long run, so it's way easier to just fail hard early.
          // We might consider throwing if `json` is missing as well, as it's a
          // fair assumption from modules that they can do
          // `require('some-package/package') without the trailing `.json` as it
          // works in Node normally.
          throw createConfigError(
            `${errorMessage}\n  Please change your configuration to include 'js'.`,
          );
        }

        break;
      }
      case 'bail': {
        const bail = oldOptions[key];
        if (typeof bail === 'boolean') {
          value = bail ? 1 : 0;
        } else if (typeof bail === 'string') {
          value = 1;
          // If Jest is invoked as `jest --bail someTestPattern` then need to
          // move the pattern from the `bail` configuration and into `argv._`
          // to be processed as an extra parameter
          argv = {...argv, _: [...argv._, bail]};
        } else {
          value = oldOptions[key];
        }
        break;
      }
      case 'displayName': {
        const displayName = oldOptions[key] as Config.DisplayName;
        /**
         * Ensuring that displayName shape is correct here so that the
         * reporters can trust the shape of the data
         */
        if (typeof displayName === 'object') {
          const {name, color} = displayName;
          if (
            !name ||
            !color ||
            typeof name !== 'string' ||
            typeof color !== 'string'
          ) {
            const errorMessage =
              `  Option "${chalk.bold('displayName')}" must be of type:\n\n` +
              '  {\n' +
              '    name: string;\n' +
              '    color: string;\n' +
              '  }\n';
            throw createConfigError(errorMessage);
          }
          value = oldOptions[key];
        } else {
          value = {
            color: getDisplayNameColor(
              Array.isArray(options.runner)
                ? options.runner[0]
                : options.runner,
            ),
            name: displayName,
          };
        }
        break;
      }
      case 'coverageThreshold': {
        value = oldOptions[key];
        if (value) {
          validateCoverageThreshold(value);
        }
        break;
      }
      case 'openHandlesTimeout': {
        // Node runs a timer with a longer delay after 1 ms.
        const maxTimeout = 2 ** 31 - 1;
        const timeout = oldOptions[key];
        if (
          typeof timeout !== 'number' ||
          !(timeout >= 0 && timeout <= maxTimeout)
        ) {
          throw createConfigError(
            `  Option "${chalk.bold('openHandlesTimeout')}" must be a number of milliseconds from 0 to ${maxTimeout}.`,
          );
        }

        value = timeout;
        break;
      }
      case 'testTimeout': {
        if (oldOptions[key] < 0) {
          throw createConfigError(
            `  Option "${chalk.bold('testTimeout')}" must be a natural number.`,
          );
        }

        value = oldOptions[key];
        break;
      }
      case 'snapshotFormat': {
        value = {...DEFAULT_CONFIG.snapshotFormat, ...oldOptions[key]};

        break;
      }
      case 'automock':
      case 'cache':
      case 'changedSince':
      case 'changedFilesWithAncestor':
      case 'ci':
      case 'clearMocks':
      case 'collectCoverage':
      case 'coverageProvider':
      case 'coverageReporters':
      case 'detectLeaks':
      case 'detectOpenHandles':
      case 'errorOnDeprecated':
      case 'expand':
      case 'extensionsToTreatAsEsm':
      case 'globals':
      case 'fakeTimers':
      case 'findRelatedTests':
      case 'forceCoverageMatch':
      case 'forceExit':
      case 'injectGlobals':
      case 'lastCommit':
      case 'listTests':
      case 'logHeapUsage':
      case 'maxConcurrency':
      case 'id':
      case 'noStackTrace':
      case 'notify':
      case 'notifyMode':
      case 'onlyChanged':
      case 'onlyFailures':
      case 'outputFile':
      case 'passWithNoTests':
      case 'randomize':
      case 'replname':
      case 'resetMocks':
      case 'resetModules':
      case 'restoreMocks':
      case 'rootDir':
      case 'runTestsByPath':
      case 'silent':
      case 'showSeed':
      case 'skipFilter':
      case 'skipNodeResolution':
      case 'slowTestThreshold':
      case 'testEnvironment':
      case 'testEnvironmentOptions':
      case 'testFailureExitCode':
      case 'testLocationInResults':
      case 'testNamePattern':
      case 'useStderr':
      case 'verbose':
      case 'waitForUnhandledRejections':
      case 'watch':
      case 'watchAll':
      case 'watchman':
      case 'workerGracefulExitTimeout':
      case 'workerThreads':
        value = oldOptions[key];
        break;
      case 'workerIdleMemoryLimit':
        try {
          value = stringToBytes(oldOptions[key], totalmem());
        } catch {
          throw createConfigError(
            `  Option ${chalk.bold('workerIdleMemoryLimit')} must be a number of bytes, a share of the memory such as ${chalk.bold('0.5')} or ${chalk.bold('50%')}, or an amount with a unit such as ${chalk.bold('500MB')}, and at least ${chalk.bold('2')} bytes unless it is ${chalk.bold('0')}, but received: ${chalk.bold(prettyFormat(oldOptions[key]))}`,
          );
        }
        break;
      case 'watchPlugins':
        value = (oldOptions[key] || []).map(watchPlugin => {
          if (typeof watchPlugin === 'string') {
            return {
              config: {},
              path: resolveWatchPlugin(newOptions.resolver, {
                filePath: watchPlugin,
                requireResolveFunction: requireResolve,
                rootDir: options.rootDir,
              }),
            };
          }
          return {
            config: watchPlugin[1] || {},
            path: resolveWatchPlugin(newOptions.resolver, {
              filePath: watchPlugin[0],
              requireResolveFunction: requireResolve,
              rootDir: options.rootDir,
            }),
          };
        });
        break;
    }
    // @ts-expect-error: automock is missing in GlobalConfig, so what
    newOptions[key] = value;
    return newOptions;
  }, newOptions);

  if (options.watchman && options.haste?.enableSymlinks) {
    throw new ValidationError(
      'Validation Error',
      'haste.enableSymlinks is incompatible with watchman',
      'Either set haste.enableSymlinks to false or do not use watchman',
    );
  }

  for (const [i, root] of newOptions.roots.entries()) {
    verifyDirectoryExists(root, `roots[${i}]`);
  }

  if (loaded.cwd !== undefined) {
    newOptions.cwd = loaded.cwd;
  }

  newOptions.testSequencer = resolveSequencer(newOptions.resolver, {
    filePath:
      options.testSequencer || require.resolve(DEFAULT_CONFIG.testSequencer),
    requireResolveFunction: requireResolve,
    rootDir: options.rootDir,
  });

  if (newOptions.runner === DEFAULT_CONFIG.runner) {
    newOptions.runner = require.resolve(newOptions.runner);
  }

  if (newOptions.runnerOptions == null) {
    newOptions.runnerOptions = {};
  }

  newOptions.nonFlagArgs = argv._?.map(arg => `${arg}`);
  const testPathPatterns = buildTestPathPatterns(
    argv,
    newOptions.runTestsByPath || newOptions.findRelatedTests,
  );
  newOptions.testPathPatterns = testPathPatterns;
  newOptions.json = !!argv.json;

  // Neither provider would collect coverage, so a threshold would always pass.
  if (
    newOptions.coverageProvider !== 'babel' &&
    newOptions.coverageProvider !== 'v8'
  ) {
    throw createConfigError(
      `  Option ${chalk.bold('coverageProvider')} must be ${chalk.bold('babel')} or ${chalk.bold('v8')}, but received: ${chalk.bold(prettyFormat(newOptions.coverageProvider))}`,
    );
  }

  // Other values can become 0, the exit code of a run that passed.
  const testFailureExitCode = String(newOptions.testFailureExitCode);
  if (!/^\d+$/.test(testFailureExitCode) || Number(testFailureExitCode) > 255) {
    throw createConfigError(
      `  Option ${chalk.bold('testFailureExitCode')} must be a whole number from 0 to 255, but received: ${chalk.bold(prettyFormat(newOptions.testFailureExitCode))}`,
    );
  }
  newOptions.testFailureExitCode = Number(testFailureExitCode);

  if (
    newOptions.lastCommit ||
    newOptions.changedFilesWithAncestor ||
    newOptions.changedSince
  ) {
    newOptions.onlyChanged = true;
  }

  if (argv.all) {
    newOptions.onlyChanged = false;
    newOptions.onlyFailures = false;
  } else if (testPathPatterns.isSet()) {
    // When passing a test path pattern we don't want to only monitor changed
    // files unless `--watch` is also passed.
    newOptions.onlyChanged = newOptions.watch;
  }

  newOptions.randomize ||= argv.randomize;

  newOptions.showSeed =
    newOptions.randomize || newOptions.showSeed || argv.showSeed;

  const upperBoundSeedValue = 2 ** 31;

  // bounds are determined by xoroshiro128plus which is used in v8 and is used here (at time of writing)
  newOptions.seed =
    argv.seed ??
    Math.floor((2 ** 32 - 1) * Math.random() - upperBoundSeedValue);
  if (
    newOptions.seed < -upperBoundSeedValue ||
    newOptions.seed > upperBoundSeedValue - 1
  ) {
    throw new ValidationError(
      'Validation Error',
      `seed value must be between \`-0x80000000\` and \`0x7fffffff\` inclusive - instead it is ${newOptions.seed}`,
    );
  }

  if (!newOptions.onlyChanged) {
    newOptions.onlyChanged = false;
  }

  if (!newOptions.lastCommit) {
    newOptions.lastCommit = false;
  }

  if (!newOptions.onlyFailures) {
    newOptions.onlyFailures = false;
  }

  if (!newOptions.watchAll) {
    newOptions.watchAll = false;
  }

  // as unknown since it can happen. We really need to fix the types here
  if (
    newOptions.moduleNameMapper === (DEFAULT_CONFIG.moduleNameMapper as unknown)
  ) {
    newOptions.moduleNameMapper = [];
  }

  if (argv.ci != null) {
    newOptions.ci = argv.ci;
  }

  newOptions.updateSnapshot =
    newOptions.ci && !argv.updateSnapshot
      ? 'none'
      : argv.updateSnapshot
        ? 'all'
        : 'new';

  newOptions.collectTests = argv.collectTests || false;

  newOptions.maxConcurrency = Number.parseInt(
    newOptions.maxConcurrency as unknown as string,
    10,
  );
  newOptions.maxWorkers = getMaxWorkers(argv, options);
  newOptions.runInBand = argv.runInBand || false;

  if (newOptions.testRegex.length > 0 && options.testMatch) {
    throw createConfigError(
      `  Configuration options ${chalk.bold('testMatch')} and` +
        ` ${chalk.bold('testRegex')} cannot be used together.`,
    );
  }

  if (newOptions.testRegex.length > 0 && !options.testMatch) {
    // Prevent the default testMatch conflicting with any explicitly
    // configured `testRegex` value
    newOptions.testMatch = [];
  }

  // If argv.json is set without an outputFile, coverageReporters shouldn't print
  // a text report to avoid polluting the JSON written to stdout.
  if (argv.json && !argv.outputFile) {
    newOptions.coverageReporters = (newOptions.coverageReporters || []).filter(
      reporter => reporter !== 'text',
    );
  }

  // If collectCoverage is enabled while using --findRelatedTests we need to
  // avoid having false negatives in the generated coverage report.
  // The following: `--findRelatedTests '/rootDir/file1.js' --coverage`
  // Is transformed to: `--findRelatedTests '/rootDir/file1.js' --coverage --collectCoverageFrom 'file1.js'`
  // where arguments to `--collectCoverageFrom` should be globs (or relative
  // paths to the rootDir)
  if (newOptions.collectCoverage && argv.findRelatedTests) {
    let collectCoverageFrom = newOptions.nonFlagArgs.map(filename => {
      filename = replaceRootDirInPath(options.rootDir, filename);
      return path.isAbsolute(filename)
        ? path.relative(options.rootDir, filename)
        : filename;
    });

    // Don't override existing collectCoverageFrom options
    if (newOptions.collectCoverageFrom) {
      collectCoverageFrom = collectCoverageFrom.reduce((patterns, filename) => {
        if (
          !globsToMatcher(newOptions.collectCoverageFrom)(
            replacePathSepForGlob(path.relative(options.rootDir, filename)),
          )
        ) {
          return patterns;
        }
        return [...patterns, filename];
      }, newOptions.collectCoverageFrom);
    }

    newOptions.collectCoverageFrom = collectCoverageFrom;
  } else if (!newOptions.collectCoverageFrom) {
    newOptions.collectCoverageFrom = [];
  }

  if (!newOptions.findRelatedTests) {
    newOptions.findRelatedTests = false;
  }

  if (!newOptions.projects) {
    newOptions.projects = [];
  }

  if (!newOptions.forceExit) {
    newOptions.forceExit = false;
  }

  if (!newOptions.logHeapUsage) {
    newOptions.logHeapUsage = false;
  }

  if (argv.shard) {
    newOptions.shard = parseShardPair(argv.shard);
  }

  return newOptions;
}

export default async function normalize(
  initialOptions: Config.InitialOptions,
  argv: Config.Argv,
  configPath?: string | null,
  projectIndex = Infinity,
  isProjectOptions?: boolean,
  cwd?: string,
): Promise<{
  hasDeprecationWarnings: boolean;
  options: AllOptions;
}> {
  const loaded = await loadOptions(initialOptions, argv, isProjectOptions, cwd);

  return {
    hasDeprecationWarnings: loaded.hasDeprecationWarnings,
    options: await normalizeOptions(
      loaded,
      argv,
      configPath,
      projectIndex,
      isProjectOptions,
    ),
  };
}
