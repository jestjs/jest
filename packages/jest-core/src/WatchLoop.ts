/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {WriteStream} from 'node:tty';
import {TestPathPatterns} from '@jest/pattern';
import type {TestContext} from '@jest/test-result';
import type {Config} from '@jest/types';
import type {IHasteMap} from 'jest-haste-map';
import {formatExecError} from 'jest-message-util';
import {isInteractive, preRunMessage, specialChars} from 'jest-util';
import {
  type AllowedConfigOptions,
  type JestHook,
  TestWatcher,
} from 'jest-watcher';
import FailedTestsCache from './FailedTestsCache';
import SearchSource from './SearchSource';
import type getChangedFilesPromise from './getChangedFilesPromise';
import createContext from './lib/createContext';
import isValidPath from './lib/isValidPath';
import {isPrintedError} from './lib/runErrors';
import updateGlobalConfig from './lib/updateGlobalConfig';
import writeJSONResults from './lib/writeJSONResults';
import runJest from './runJest';
import type {Filter, RunOutcome} from './types';

const {print: preRunMessagePrint} = preRunMessage;

// A test that writes to a watched file changes it in every run, so reruns for
// changes during a run need a limit. A key press or a file change between runs
// resets the count.
const MAX_RERUNS_FOR_CHANGES_DURING_RUN = 2;

// Every project has its own haste map, and each one reports a change up to 30 ms
// after it happened. A run that starts before the last report uses stale files.
const OTHER_PROJECTS_DELAY = 50;

type ChangeEvent = Parameters<Parameters<IHasteMap['on']>[1]>[0];

type WatchLoopOptions = {
  contexts: Array<TestContext>;
  filter?: Filter;
  getChangedFiles: typeof getChangedFilesPromise;
  globalConfig: Config.GlobalConfig;
  hasteMapInstances: Array<IHasteMap>;
  hooks: JestHook;
  onFileChange: () => void;
  onOutcome: (
    outcome: RunOutcome,
    globalConfig: Config.GlobalConfig,
  ) => Promise<unknown>;
  onRunComplete: (globalConfig: Config.GlobalConfig) => void;
  outputStream: WriteStream;
};

export default class WatchLoop {
  private readonly _contexts: Array<TestContext>;
  private readonly _failedTestsCache = new FailedTestsCache();
  private readonly _filter?: Filter;
  private readonly _getChangedFiles: typeof getChangedFilesPromise;
  // `globalConfig` will be constantly updated and reassigned as a result of
  // watch mode interactions.
  private _globalConfig: Config.GlobalConfig;
  private readonly _hasteMapInstances: Array<IHasteMap>;
  private readonly _hooks: JestHook;
  private readonly _onFileChange: WatchLoopOptions['onFileChange'];
  private readonly _onOutcome: WatchLoopOptions['onOutcome'];
  private readonly _onRunComplete: WatchLoopOptions['onRunComplete'];
  private readonly _outputStream: WriteStream;

  // A file changed while a run was in progress, so that run did not see it.
  private _hasChangesDuringRun = false;
  private _isRunning = false;
  private _isStopped = false;
  private _pendingRun: NodeJS.Timeout | undefined;
  private _rerunsForChangesDuringRun = 0;
  // A plugin can start a run while the one before it is still returning.
  private readonly _runs = new Set<Promise<void>>();
  private _searchSources: Array<{
    context: TestContext;
    searchSource: SearchSource;
  }>;
  private _testWatcher = new TestWatcher({isWatchMode: true});

  constructor(options: WatchLoopOptions) {
    this._contexts = options.contexts;
    this._filter = options.filter;
    this._getChangedFiles = options.getChangedFiles;
    this._globalConfig = options.globalConfig;
    this._hasteMapInstances = options.hasteMapInstances;
    this._hooks = options.hooks;
    this._onFileChange = options.onFileChange;
    this._onOutcome = options.onOutcome;
    this._onRunComplete = options.onRunComplete;
    this._outputStream = options.outputStream;
    this._searchSources = this._contexts.map(context => ({
      context,
      searchSource: new SearchSource(context),
    }));
  }

  get globalConfig(): Config.GlobalConfig {
    return this._globalConfig;
  }

  get isRunning(): boolean {
    return this._isRunning;
  }

  /** Starts to listen for file changes. The first run is up to the caller. */
  start(): void {
    this._emitFileChange();

    // Projects can share a haste map.
    const uniqueHasteMapInstances = new Set(this._hasteMapInstances);
    for (const hasteMapInstance of uniqueHasteMapInstances) {
      hasteMapInstance.on('change', event => {
        this._onHasteMapChange(
          hasteMapInstance,
          event,
          uniqueHasteMapInstances.size > 1,
        );
      });
    }
  }

  /**
   * Cancels the current run and starts no other. Resolves when that run has
   * ended. The haste maps belong to the caller, which has to end them.
   */
  async stop(): Promise<void> {
    this._isStopped = true;
    clearTimeout(this._pendingRun);
    this._pendingRun = undefined;
    this.cancel();
    await Promise.allSettled(this._runs);
  }

  async run(
    globalConfig: Config.GlobalConfig = this._globalConfig,
  ): Promise<void> {
    if (this._isRunning || this._isStopped) {
      return;
    }

    const run = this._run(globalConfig);
    this._runs.add(run);
    try {
      await run;
    } finally {
      this._runs.delete(run);
    }
  }

  cancel(): void {
    if (!this._isRunning) {
      return;
    }

    // The user stopped the run, so do not start another one right after it.
    this._hasChangesDuringRun = false;
    void this._testWatcher.setState({interrupted: true});
  }

  resetRerunLimit(): void {
    this._rerunsForChangesDuringRun = 0;
  }

  updateConfig(options: AllowedConfigOptions): void {
    this._globalConfig = updateGlobalConfig(this._globalConfig, options);
  }

  async updateConfigAndRun({
    bail,
    changedSince,
    collectCoverage,
    collectCoverageFrom,
    coverageDirectory,
    coverageReporters,
    findRelatedTests,
    mode,
    nonFlagArgs,
    notify,
    notifyMode,
    onlyFailures,
    reporters,
    testNamePattern,
    testPathPatterns,
    updateSnapshot,
    verbose,
  }: AllowedConfigOptions = {}): Promise<void> {
    const previousUpdateSnapshot = this._globalConfig.updateSnapshot;
    this.updateConfig({
      bail,
      changedSince,
      collectCoverage,
      collectCoverageFrom,
      coverageDirectory,
      coverageReporters,
      findRelatedTests,
      mode,
      nonFlagArgs,
      notify,
      notifyMode,
      onlyFailures,
      reporters,
      testNamePattern,
      testPathPatterns,
      updateSnapshot,
      verbose,
    });

    void this.run();
    this.updateConfig({
      // updateSnapshot is not sticky after a run.
      updateSnapshot:
        previousUpdateSnapshot === 'all' ? 'none' : previousUpdateSnapshot,
    });
  }

  private _onHasteMapChange(
    hasteMapInstance: IHasteMap,
    {eventsQueue, hasteFS, moduleMap}: ChangeEvent,
    hasOtherHasteMaps: boolean,
  ): void {
    if (this._isStopped) {
      return;
    }

    const validPaths = eventsQueue.filter(({filePath}) =>
      isValidPath(this._globalConfig, filePath),
    );

    if (validPaths.length === 0) {
      return;
    }

    this._onFileChange();

    this._searchSources = this._searchSources.map((searchSource, index) => {
      if (this._hasteMapInstances[index] !== hasteMapInstance) {
        return searchSource;
      }
      const context = (this._contexts[index] = createContext(
        this._contexts[index].config,
        {hasteFS, moduleMap},
      ));
      return {context, searchSource: new SearchSource(context)};
    });
    this._emitFileChange();
    if (this._isRunning) {
      this._hasChangesDuringRun = true;
      return;
    }

    this.resetRerunLimit();
    if (hasOtherHasteMaps) {
      this._pendingRun ??= setTimeout(() => this.run(), OTHER_PROJECTS_DELAY);
    } else {
      void this.run();
    }
  }

  private _emitFileChange(): void {
    if (!this._hooks.isUsed('onFileChange')) {
      return;
    }

    const projects = this._searchSources.map(({context, searchSource}) => ({
      config: context.config,
      testPaths: searchSource
        .findMatchingTests(
          new TestPathPatterns([]).toExecutor({
            rootDir: context.config.rootDir,
          }),
        )
        .tests.map(t => t.path),
    }));
    this._hooks.getEmitter().onFileChange({projects});
  }

  private async _run(globalConfig: Config.GlobalConfig): Promise<void> {
    clearTimeout(this._pendingRun);
    this._pendingRun = undefined;
    this._testWatcher = new TestWatcher({isWatchMode: true});
    if (isInteractive) {
      this._outputStream.write(specialChars.CLEAR);
    }
    preRunMessagePrint(this._outputStream);
    this._isRunning = true;
    this._hasChangesDuringRun = false;
    const configs = this._contexts.map(context => context.config);
    const changedFilesPromise = this._getChangedFiles(globalConfig, configs);

    try {
      const outcome = await runJest({
        changedFilesPromise,
        contexts: this._contexts,
        failedTestsCache: this._failedTestsCache,
        filter: this._filter,
        globalConfig,
        jestHooks: this._hooks.getEmitter(),
        onComplete: results => {
          if (globalConfig.json) {
            writeJSONResults(
              results,
              globalConfig.outputFile,
              this._outputStream,
            );
          }

          this._isRunning = false;
          this._hooks.getEmitter().onTestRunComplete(results);

          this._onRunComplete(globalConfig);
          this._failedTestsCache.setTestResults(results.testResults);
        },
        outputStream: this._outputStream,
        printError: error => this._printError(error),
        startRun: nextGlobalConfig => this.run(nextGlobalConfig),
        testWatcher: this._testWatcher,
      });
      await this._onOutcome(outcome, globalConfig);
    } catch (error) {
      // `onComplete` is not called when `runJest` throws before the end.
      this._isRunning = false;

      // Errors thrown inside `runJest`, e.g. by resolvers, are caught here for
      // continuous watch mode execution.
      if (!isPrintedError(error)) {
        this._printError(error);
      }
    }

    this._runForChangesDuringRun();
  }

  private _runForChangesDuringRun(): void {
    if (!this._hasChangesDuringRun || this._isRunning || this._isStopped) {
      return;
    }

    if (this._rerunsForChangesDuringRun >= MAX_RERUNS_FOR_CHANGES_DURING_RUN) {
      this._outputStream.write(
        '\nFiles changed during the last run. Press Enter to run the tests again.\n',
      );
      return;
    }

    this._rerunsForChangesDuringRun++;
    void this.run();
  }

  private _printError(error: unknown): void {
    // We need to reprint errors to the terminal and give just a little bit of
    // extra space so they fit below `preRunMessagePrint` message nicely.
    console.error(
      `\n\n${formatExecError(error as any, this._contexts[0].config, {
        noStackTrace: false,
      })}`,
    );
  }
}
