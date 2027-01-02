/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {setImmediate} from 'node:timers/promises';
import type {JestEnvironment} from '@jest/environment';
import {
  type TestFileEvent,
  type TestResult,
  copyTestResult,
} from '@jest/test-result';
import type {Config} from '@jest/types';
import type Runtime from 'jest-runtime';
import type {SnapshotState} from 'jest-snapshot';

const FRAMEWORK_INITIALIZER = require.resolve('./jestAdapterInit');

const jestAdapter = async (
  globalConfig: Config.GlobalConfig,
  config: Config.ProjectConfig,
  environment: JestEnvironment,
  runtime: Runtime,
  testPath: string,
  sendMessageToJest?: TestFileEvent,
): Promise<TestResult> => {
  const frameworkInitializer = runtime.requireInternalModule<
    typeof import('./jestAdapterInit')
  >(FRAMEWORK_INITIALIZER);

  try {
    return await runTestFile(
      frameworkInitializer,
      globalConfig,
      config,
      environment,
      runtime,
      testPath,
      sendMessageToJest,
    );
  } catch (error) {
    // Node reports the rejections from loading the file after the microtask
    // queue is empty. Without a listener, they would crash the process.
    await setImmediate();
    try {
      await frameworkInitializer.teardown();
    } catch {
      // The error that stopped the test file is the one to report.
    }
    throw error;
  }
};

const runTestFile = async (
  frameworkInitializer: typeof import('./jestAdapterInit'),
  globalConfig: Config.GlobalConfig,
  config: Config.ProjectConfig,
  environment: JestEnvironment,
  runtime: Runtime,
  testPath: string,
  sendMessageToJest?: TestFileEvent,
): Promise<TestResult> => {
  const {
    collectTestsWithoutRunning,
    initialize,
    isInConcurrentTest,
    runAndTransformResultsToJestFormat,
  } = frameworkInitializer;

  // A custom runtime can be older than this method.
  const getTransformTime = () => runtime.getTransformTime?.() ?? 0;
  const transformTimeBeforeSerializers = getTransformTime();
  let loadSnapshotSerializersStart: number | undefined;
  let loadSnapshotSerializersEnd: number | undefined;

  const {globals, snapshotState} = await initialize({
    config,
    environment,
    formatStack: Error.prepareStackTrace,
    globalConfig,
    // Only used for `snapshotSerializers`.
    localRequire: <T>(path: string) => {
      loadSnapshotSerializersStart ??= Date.now();
      const serializer = runtime.requireModule<T>(path);
      loadSnapshotSerializersEnd = Date.now();
      return serializer;
    },
    parentProcess: process,
    runtime,
    sendMessageToJest,
    setGlobalsForRuntime: runtime.setGlobalsForRuntime.bind(runtime),
    testPath,
  });

  if (config.fakeTimers.enableGlobally) {
    if (config.fakeTimers.legacyFakeTimers) {
      // during setup, this cannot be null (and it's fine to explode if it is)
      environment.fakeTimers!.useFakeTimers();
    } else {
      environment.fakeTimersModern!.useFakeTimers();
    }
  }

  globals.beforeEach(() => {
    // These options reset the whole test file, which would break the concurrent
    // tests that are still running.
    if (isInConcurrentTest()) {
      return;
    }

    if (config.resetModules) {
      runtime.resetModules();
    }

    if (config.clearMocks) {
      runtime.clearAllMocks();
    }

    if (config.resetMocks) {
      runtime.resetAllMocks();

      if (
        config.fakeTimers.enableGlobally &&
        config.fakeTimers.legacyFakeTimers
      ) {
        // during setup, this cannot be null (and it's fine to explode if it is)
        environment.fakeTimers!.useFakeTimers();
      }
    }

    if (config.restoreMocks) {
      runtime.restoreAllMocks();
    }
  });

  const transformTimeBeforeSetup = getTransformTime();
  const setupAfterEnvStart = Date.now();
  for (const path of config.setupFilesAfterEnv) {
    const esm = runtime.unstable_shouldLoadAsEsm(path);

    if (esm) {
      await runtime.unstable_importModule(path);
    } else {
      const setupFile = runtime.requireModule(path);
      if (typeof setupFile === 'function') {
        await setupFile();
      }
    }
  }
  const setupAfterEnvEnd = Date.now();

  const transformTimeBeforeLoad = getTransformTime();
  const loadTestFileStart = Date.now();
  const esm = runtime.unstable_shouldLoadAsEsm(testPath);

  if (esm) {
    await runtime.unstable_importModule(testPath);
  } else {
    runtime.requireModule(testPath);
  }

  if (globalConfig.collectTests) {
    // Node reports the rejections from loading the file after the microtask
    // queue is empty. Without a listener, they would crash the process.
    await setImmediate();
    const results = await collectTestsWithoutRunning({
      config,
      globalConfig,
      testPath,
    });
    return copyTestResult(results);
  }

  const loadTestFileEnd = Date.now();
  const transformTimeBeforeRun = getTransformTime();
  const setupAfterEnvPerfStats = {
    setupAfterEnvEnd,
    setupAfterEnvStart,
  };

  const runTestsStart = Date.now();
  let runTestsEnd: number | undefined;
  let runTestsTransformTime: number | undefined;
  const results = await runAndTransformResultsToJestFormat({
    config,
    globalConfig,
    // `jestAdapterInit` runs in the test environment, where tests can mock the
    // clock.
    onRunEnd: () => {
      runTestsEnd = Date.now();
      runTestsTransformTime = getTransformTime() - transformTimeBeforeRun;
    },
    setupAfterEnvPerfStats,
    testPath,
  });
  Object.assign(results.perfStats, {
    loadSnapshotSerializersEnd,
    loadSnapshotSerializersStart,
    loadSnapshotSerializersTransformTime:
      transformTimeBeforeSetup - transformTimeBeforeSerializers,
    loadTestFileEnd,
    loadTestFileStart,
    loadTestFileTransformTime: transformTimeBeforeRun - transformTimeBeforeLoad,
    runTestsEnd,
    runTestsStart,
    runTestsTransformTime,
    setupAfterEnvTransformTime:
      transformTimeBeforeLoad - transformTimeBeforeSetup,
  });

  _addSnapshotData(results, snapshotState);

  // We need to copy the results object to ensure we don't leaks the prototypes
  // from the VM. Jasmine creates the result objects in the parent process, we
  // should consider doing that for circus as well.
  return copyTestResult(results);
};

const _addSnapshotData = (
  results: TestResult,
  snapshotState: SnapshotState,
) => {
  for (const {fullName, status, failing} of results.testResults) {
    if (
      status === 'pending' ||
      status === 'failed' ||
      (failing && status === 'passed')
    ) {
      // If test is skipped or failed, we don't want to mark
      // its snapshots as obsolete.
      // When tests called with test.failing pass, they've thrown an exception,
      // so maintain any snapshots after the error.
      snapshotState.markSnapshotsAsCheckedForTest(fullName);
    }
  }

  const uncheckedCount = snapshotState.getUncheckedCount();
  const uncheckedKeys = snapshotState.getUncheckedKeys();
  if (uncheckedCount) {
    snapshotState.removeUncheckedKeys();
  }

  const status = snapshotState.save();
  results.snapshot.fileDeleted = status.deleted;
  results.snapshot.added = snapshotState.added;
  results.snapshot.matched = snapshotState.matched;
  results.snapshot.unmatched = snapshotState.unmatched;
  results.snapshot.updated = snapshotState.updated;
  results.snapshot.unchecked = status.deleted ? 0 : uncheckedCount;
  // Copy the array to prevent memory leaks
  results.snapshot.uncheckedKeys = [...uncheckedKeys];
};

export default jestAdapter;
