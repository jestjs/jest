/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import chalk from 'chalk';
import exit from 'exit-x';
import * as fs from 'graceful-fs';
import prompts from 'prompts';
import {constants} from 'jest-config';
import {clearLine, tryRealpath} from 'jest-util';
import {
  MalformedPackageJsonError,
  MultipleConfigsError,
  NotFoundPackageJsonError,
} from './errors';
import generateConfigFile from './generateConfigFile';
import modifyPackageJson from './modifyPackageJson';
import defaultQuestions, {testScriptQuestion} from './questions';
import type {ProjectPackageJson, PromptsResults} from './types';

const {
  JEST_CONFIG_BASE_NAME,
  JEST_CONFIG_EXT_CJS,
  JEST_CONFIG_EXT_CTS,
  JEST_CONFIG_EXT_JS,
  JEST_CONFIG_EXT_MJS,
  JEST_CONFIG_EXT_MTS,
  JEST_CONFIG_EXT_TS,
  JEST_CONFIG_EXT_ORDER,
  PACKAGE_JSON,
} = constants;

const getConfigFilename = (ext: string) => JEST_CONFIG_BASE_NAME + ext;

// Also finds a symbolic link whose target doesn't exist
const lstat = (file: string) => fs.lstatSync(file, {throwIfNoEntry: false});

const getNewConfigExt = (
  useTypescript: boolean,
  packageType: ProjectPackageJson['type'],
) => {
  if (useTypescript) {
    // Node runs a `.ts` file in this package as CommonJS.
    return packageType === 'commonjs'
      ? JEST_CONFIG_EXT_MTS
      : JEST_CONFIG_EXT_TS;
  }
  return packageType === 'module' ? JEST_CONFIG_EXT_MJS : JEST_CONFIG_EXT_JS;
};

const isEsmConfig = (
  configPath: string,
  useTypescript: boolean,
  packageType: ProjectPackageJson['type'],
) => {
  switch (path.extname(configPath)) {
    case JEST_CONFIG_EXT_MJS:
    case JEST_CONFIG_EXT_MTS:
      return true;
    case JEST_CONFIG_EXT_CJS:
    case JEST_CONFIG_EXT_CTS:
      return false;
    default:
      return packageType === 'module' || (useTypescript && packageType == null);
  }
};

export async function runCLI(): Promise<void> {
  try {
    const rootDir = process.argv[2];
    await runCreate(rootDir);
  } catch (error: unknown) {
    clearLine(process.stderr);
    clearLine(process.stdout);
    if (error instanceof Error && Boolean(error?.stack)) {
      console.error(chalk.red(error.stack));
    } else {
      console.error(chalk.red(error));
    }

    exit(1);
    throw error;
  }
}

export async function runCreate(rootDir = process.cwd()): Promise<void> {
  rootDir = tryRealpath(rootDir);
  // prerequisite checks
  const projectPackageJsonPath = path.join(rootDir, PACKAGE_JSON);

  if (!fs.existsSync(projectPackageJsonPath)) {
    throw new NotFoundPackageJsonError(rootDir);
  }

  const questions = [...defaultQuestions];
  let hasJestProperty = false;
  let projectPackageJson: ProjectPackageJson;

  try {
    projectPackageJson = JSON.parse(
      fs.readFileSync(projectPackageJsonPath, 'utf8'),
    ) as ProjectPackageJson;
  } catch {
    throw new MalformedPackageJsonError(projectPackageJsonPath);
  }

  if (projectPackageJson.jest) {
    hasJestProperty = true;
  }

  const existingJestConfigExts = JEST_CONFIG_EXT_ORDER.filter(ext =>
    lstat(path.join(rootDir, getConfigFilename(ext))),
  );
  if (existingJestConfigExts.length > 1) {
    throw new MultipleConfigsError(
      rootDir,
      existingJestConfigExts.map(getConfigFilename),
    );
  }
  const existingJestConfigExt = existingJestConfigExts.at(0);

  if (hasJestProperty || existingJestConfigExt != null) {
    const result: {continue: boolean} = await prompts({
      initial: true,
      message:
        'It seems that you already have a jest configuration, do you want to override it?',
      name: 'continue',
      type: 'confirm',
    });

    if (!result.continue) {
      console.log();
      console.log('Aborting...');
      return;
    }
  }

  // Add test script installation only if needed
  if (projectPackageJson.scripts?.test !== 'jest') {
    questions.unshift(testScriptQuestion);
  }

  // Start the init process
  console.log();
  console.log(
    chalk.underline(
      'The following questions will help Jest to create a suitable configuration for your project\n',
    ),
  );

  let promptAborted = false;

  const results = (await prompts(questions, {
    onCancel: () => {
      promptAborted = true;
    },
  })) as PromptsResults;

  if (promptAborted) {
    console.log();
    console.log('Aborting...');
    return;
  }

  const {type: packageType} = projectPackageJson;

  // Determine if Jest should use JS or TS for the config file
  const newJestConfigExt = getNewConfigExt(results.useTypescript, packageType);

  // An existing file keeps its extension if that fits the new config
  const fittingExt = results.useTypescript ? /^\.[cm]?ts$/ : /^\.[cm]?js$/;
  const jestConfigExt =
    existingJestConfigExt != null && fittingExt.test(existingJestConfigExt)
      ? existingJestConfigExt
      : newJestConfigExt;

  // Determine Jest config path
  const jestConfigPath = path.join(rootDir, getConfigFilename(jestConfigExt));

  const shouldModifyScripts = results.scripts;

  const generatedConfig = generateConfigFile(
    results,
    isEsmConfig(jestConfigPath, results.useTypescript, packageType),
  );

  const oldJestConfigPath =
    existingJestConfigExt == null
      ? undefined
      : path.join(rootDir, getConfigFilename(existingJestConfigExt));

  // Renaming would also replace a read-only file, and drop the permissions
  const oldStats = oldJestConfigPath == null ? null : lstat(oldJestConfigPath);
  const mode = oldStats?.isFile() ? oldStats.mode : undefined;
  if (oldJestConfigPath != null && mode != null) {
    fs.accessSync(oldJestConfigPath, fs.constants.W_OK);
  }

  // Renaming keeps the old config if the write fails, and replaces a symbolic
  // link instead of the file it points to, which other projects may use
  const temporaryPath = `${jestConfigPath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, generatedConfig);
    if (mode != null) {
      fs.chmodSync(temporaryPath, mode);
    }
    fs.renameSync(temporaryPath, jestConfigPath);
  } catch (error) {
    fs.rmSync(temporaryPath, {force: true});
    throw error;
  }

  console.log('');
  console.log(
    `📝  Configuration file created at ${chalk.cyan(jestConfigPath)}`,
  );

  // The old config is only removed once the new one is there
  if (oldJestConfigPath != null && oldJestConfigPath !== jestConfigPath) {
    fs.unlinkSync(oldJestConfigPath);

    console.log('');
    console.log(`🗑️  Removed ${chalk.cyan(oldJestConfigPath)}`);
  }

  if (!shouldModifyScripts && !hasJestProperty) {
    return;
  }

  const modifiedPackageJson = modifyPackageJson({
    projectPackageJson,
    shouldModifyScripts,
  });

  fs.writeFileSync(projectPackageJsonPath, modifiedPackageJson);

  console.log('');
  console.log(`✏️  Modified ${chalk.cyan(projectPackageJsonPath)}`);
}
