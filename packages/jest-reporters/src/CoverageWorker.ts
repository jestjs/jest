/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import exit from 'exit-x';
import * as fs from 'graceful-fs';
import type {Config} from '@jest/types';
import generateEmptyCoverage, {
  type CoverageWorkerResult,
} from './generateEmptyCoverage';
import type {ReporterContext} from './types';

type SerializeSet<T> = T extends Set<infer U> ? Array<U> : T;

type CoverageReporterContext = Pick<
  ReporterContext,
  'changedFiles' | 'sourcesRelatedToTestsInChangedFiles'
>;

type CoverageReporterSerializedContext = {
  [K in keyof CoverageReporterContext]: SerializeSet<ReporterContext[K]>;
};

export type CoverageWorkerData = {
  config: Config.ProjectConfig;
  context: CoverageReporterSerializedContext;
  globalConfig: Config.GlobalConfig;
  path: string;
};

// `jest-worker` calls this in a worker. Without workers, this file runs in the
// main process, which must keep its own way of handling uncaught errors.
export function setup(): void {
  // Make sure uncaught errors are logged before we exit.
  process.on('uncaughtException', err => {
    if (err.stack) {
      console.error(err.stack);
    } else {
      console.error(err);
    }
    exit(1);
  });
}

export function worker({
  config,
  globalConfig,
  path,
  context,
}: CoverageWorkerData): Promise<CoverageWorkerResult | null> {
  return generateEmptyCoverage(
    () => fs.readFileSync(path, 'utf8'),
    path,
    globalConfig,
    config,
    context.changedFiles && new Set(context.changedFiles),
    context.sourcesRelatedToTestsInChangedFiles &&
      new Set(context.sourcesRelatedToTestsInChangedFiles),
  );
}
