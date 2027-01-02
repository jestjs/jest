/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {performance} from 'node:perf_hooks';
import type {WriteStream} from 'node:tty';
import chalk from 'chalk';
import * as fs from 'graceful-fs';
import type {AggregatedResult, TestContext} from '@jest/test-result';
import type {Config} from '@jest/types';
import {readConfigs} from 'jest-config';
import type {IHasteMap} from 'jest-haste-map';
import {pluralize, preRunMessage} from 'jest-util';
import {TestWatcher} from 'jest-watcher';
import buildContextsAndHasteMaps from '../buildContextsAndHasteMaps';
import {formatHandleErrors} from '../collectHandles';
import getChangedFilesPromise from '../getChangedFilesPromise';
import getConfigsOfProjectsToRun from '../getConfigsOfProjectsToRun';
import getProjectNamesMissingWarning from '../getProjectNamesMissingWarning';
import getSelectProjectsMessage from '../getSelectProjectsMessage';
import exitAndWait from '../lib/exitAndWait';
import getResultsOrExit, {
  exitIfChangedFilesFailed,
} from '../lib/getResultsOrExit';
import handleDeprecationWarnings from '../lib/handleDeprecationWarnings';
import logDebugMessages from '../lib/logDebugMessages';
import reportUnfinishedRun from '../lib/reportUnfinishedRun';
import writeJSONResults from '../lib/writeJSONResults';
import runJest from '../runJest';
import setUpFilter from '../setUpFilter';
import type {ChangedFilesResult, Filter} from '../types';
import watch from '../watch';

const {print: preRunMessagePrint} = preRunMessage;

type RunCLIResult = {
  results: AggregatedResult;
  globalConfig: Config.GlobalConfig;
};

export async function runCLI(
  argv: Config.Argv,
  projects: Array<string>,
): Promise<RunCLIResult> {
  process.once('beforeExit', reportUnfinishedRun);
  try {
    return await runProjects(argv, projects);
  } finally {
    process.off('beforeExit', reportUnfinishedRun);
  }
}

async function runProjects(
  argv: Config.Argv,
  projects: Array<string>,
): Promise<RunCLIResult> {
  performance.mark('jest/runCLI:start');

  // If we output a JSON object, we can't write anything to stdout, since
  // it'll break the JSON structure and it won't be valid.
  const outputStream =
    argv.json || argv.useStderr ? process.stderr : process.stdout;

  const {globalConfig, configs, hasDeprecationWarnings} = await readConfigs(
    argv,
    projects,
  );

  if (globalConfig.watch || globalConfig.watchAll) {
    // `runCLI` never settles in watch mode.
    process.off('beforeExit', reportUnfinishedRun);
  }

  if (argv.debug) {
    logDebugMessages(globalConfig, configs, outputStream);
  }

  if (argv.showConfig) {
    logDebugMessages(globalConfig, configs, process.stdout);
    return exitAndWait(0);
  }

  if (argv.clearCache) {
    clearCacheDirectories(configs);
    return exitAndWait(0);
  }

  const configsOfProjectsToRun = selectProjectsToRun(
    configs,
    argv,
    outputStream,
  );

  // Queries to hg/git can take a while, so we need to start the process
  // as soon as possible, so by the time we need the result it's already there.
  const changedFilesPromise = startFindingChangedFiles(
    globalConfig,
    configsOfProjectsToRun,
  );
  void exitIfChangedFilesFailed(changedFilesPromise);

  const filter = setUpFilter(globalConfig);

  const {contexts, hasteMapInstances} = await buildContextsAndHasteMaps(
    configsOfProjectsToRun,
    globalConfig,
    outputStream,
  );

  if (globalConfig.watch || globalConfig.watchAll) {
    await runWatch(
      contexts,
      hasDeprecationWarnings,
      globalConfig,
      outputStream,
      hasteMapInstances,
      filter,
    );
    // If in watch mode, return the promise that will never resolve.
    // If the watch mode is interrupted, watch should handle the process
    // shutdown.
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    return new Promise(() => {});
  }

  const results = await runWithoutWatch(
    globalConfig,
    contexts,
    outputStream,
    changedFilesPromise,
    filter,
  );

  // A `testResultsProcessor` can return nothing.
  if (!results) {
    throw new Error(
      'AggregatedResult must be present after test run is complete',
    );
  }

  printOpenHandles(results, configs[0]);

  performance.mark('jest/runCLI:end');
  return {globalConfig, results};
}

function clearCacheDirectories(configs: Array<Config.ProjectConfig>): void {
  // stick in a Set to dedupe the deletions
  const uniqueConfigDirectories = new Set(
    configs.map(config => config.cacheDirectory),
  );
  for (const cacheDirectory of uniqueConfigDirectories) {
    fs.rmSync(cacheDirectory, {force: true, recursive: true});
    process.stdout.write(`Cleared ${cacheDirectory}\n`);
  }
}

function selectProjectsToRun(
  configs: Array<Config.ProjectConfig>,
  {
    ignoreProjects,
    selectProjects,
  }: Pick<Config.Argv, 'ignoreProjects' | 'selectProjects'>,
  outputStream: WriteStream,
): Array<Config.ProjectConfig> {
  const configsOfProjectsToRun = getConfigsOfProjectsToRun(configs, {
    ignoreProjects,
    selectProjects,
  });
  if (selectProjects || ignoreProjects) {
    const namesMissingWarning = getProjectNamesMissingWarning(configs, {
      ignoreProjects,
      selectProjects,
    });
    if (namesMissingWarning) {
      outputStream.write(namesMissingWarning);
    }
    outputStream.write(
      getSelectProjectsMessage(configsOfProjectsToRun, {
        ignoreProjects,
        selectProjects,
      }),
    );
  }
  return configsOfProjectsToRun;
}

function startFindingChangedFiles(
  globalConfig: Config.GlobalConfig,
  configs: Array<Config.ProjectConfig>,
): Promise<ChangedFilesResult> | undefined {
  const changedFilesPromise = getChangedFilesPromise(globalConfig, configs);
  if (changedFilesPromise) {
    performance.mark('jest/getChangedFiles:start');
    changedFilesPromise.finally(() => {
      performance.mark('jest/getChangedFiles:end');
    });
  }
  return changedFilesPromise;
}

function printOpenHandles(
  {openHandles}: AggregatedResult,
  config: Config.ProjectConfig,
): void {
  if (!(openHandles && openHandles.length > 0)) {
    return;
  }

  const formatted = formatHandleErrors(openHandles, config);

  const openHandlesString = pluralize('open handle', formatted.length, 's');

  const message =
    chalk.red(
      `\nJest has detected the following ${openHandlesString} potentially keeping Jest from exiting:\n\n`,
    ) + formatted.join('\n\n');

  console.error(message);
}

const runWatch = async (
  contexts: Array<TestContext>,
  hasDeprecationWarnings: boolean,
  globalConfig: Config.GlobalConfig,
  outputStream: WriteStream,
  hasteMapInstances: Array<IHasteMap>,
  filter?: Filter,
) => {
  if (hasDeprecationWarnings) {
    const shouldContinue = await handleDeprecationWarnings(
      outputStream,
      process.stdin,
    );
    if (!shouldContinue) {
      return exitAndWait(0);
    }
  }

  return watch(
    globalConfig,
    contexts,
    outputStream,
    hasteMapInstances,
    undefined,
    undefined,
    filter,
  );
};

const runWithoutWatch = async (
  globalConfig: Config.GlobalConfig,
  contexts: Array<TestContext>,
  outputStream: WriteStream,
  changedFilesPromise?: Promise<ChangedFilesResult>,
  filter?: Filter,
): Promise<AggregatedResult> => {
  const run = async (): Promise<AggregatedResult> => {
    if (!globalConfig.listTests) {
      preRunMessagePrint(outputStream);
    }
    const outcome = await runJest({
      changedFilesPromise,
      contexts,
      failedTestsCache: undefined,
      filter,
      globalConfig,
      onComplete: results => {
        if (globalConfig.json) {
          writeJSONResults(results, globalConfig.outputFile, outputStream);
        }
      },
      outputStream,
      startRun: async () => {
        await run();
      },
      testWatcher: new TestWatcher({isWatchMode: false}),
    });
    return getResultsOrExit(outcome, globalConfig, outputStream);
  };
  return run();
};
