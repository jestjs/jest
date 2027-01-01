/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {V8Coverage} from 'collect-v8-coverage';
import * as fs from 'graceful-fs';
import type {V8CoverageResult} from '@jest/test-result';
import type {TransformResult} from '@jest/transform';

type NodeCoverageReport = {
  result: V8Coverage;
  'source-map-cache'?: Record<
    string,
    {data: {sourcesContent?: Array<string>} | null; lineLengths: Array<number>}
  >;
};

// Node only saves the line lengths of compiled code, which is all that is
// needed to map offsets.
function restoreCompiledCode(
  filename: string,
  lineLengths: Array<number>,
  sourceMap: {sourcesContent?: Array<string>},
): TransformResult {
  const encodedMap = Buffer.from(JSON.stringify(sourceMap)).toString('base64');
  return {
    code: [
      ...lineLengths.map(length => '.'.repeat(length)),
      `//# sourceMappingURL=data:application/json;base64,${encodedMap}`,
    ].join('\n'),
    originalCode:
      sourceMap.sourcesContent?.[0] ?? fs.readFileSync(filename, 'utf8'),
    sourceMapPath: null,
  };
}

function isCodeOnDisk(
  filename: string,
  {functions, url}: V8Coverage[number],
): boolean {
  const lengthOnDisk = fs.readFileSync(filename, 'utf8').length;
  const scriptLength = functions[0]?.ranges[0].endOffset;
  return (
    scriptLength === lengthOnDisk ||
    // Node keeps all offsets when it strips types, and appends this comment.
    scriptLength === lengthOnDisk + `\n\n//# sourceURL=${url}`.length
  );
}

/**
 * Collects the coverage that Node writes when a child process or worker thread
 * exits. Node passes `NODE_V8_COVERAGE` on even if a test sets its own `env`.
 */
export class ChildProcessCoverage {
  private directory: string | undefined;

  start(): void {
    // Another tool, e.g. `c8`, already collects this coverage.
    if (process.env.NODE_V8_COVERAGE) {
      return;
    }
    this.directory = path.join(tmpdir(), `jest-coverage-${randomUUID()}`);
    process.env.NODE_V8_COVERAGE = this.directory;
  }

  stop(shouldCollect: (filename: string) => boolean): V8CoverageResult {
    const {directory} = this;
    if (directory === undefined) {
      return [];
    }
    this.directory = undefined;
    delete process.env.NODE_V8_COVERAGE;

    // Node creates the directory when the first process exits.
    if (!fs.existsSync(directory)) {
      return [];
    }

    try {
      return fs
        .readdirSync(directory)
        .flatMap(file =>
          this.readReport(path.join(directory, file), shouldCollect),
        );
    } finally {
      try {
        fs.rmSync(directory, {force: true, maxRetries: 3, recursive: true});
      } catch {
        // A process that is still running can write to it meanwhile.
      }
    }
  }

  private readReport(
    reportPath: string,
    shouldCollect: (filename: string) => boolean,
  ): V8CoverageResult {
    let report: NodeCoverageReport;
    try {
      report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    } catch {
      // The process is still writing it, or was killed while it did.
      return [];
    }

    const coverage: V8CoverageResult = [];
    for (const script of report.result) {
      if (!script.url.startsWith('file://')) {
        continue;
      }
      const filename = fileURLToPath(script.url);
      if (!shouldCollect(filename) || !fs.existsSync(filename)) {
        continue;
      }

      const result = {...script, url: filename};
      const compiled = report['source-map-cache']?.[script.url];
      if (isCodeOnDisk(filename, script)) {
        coverage.push({codeTransformResult: undefined, result});
      } else if (compiled?.data) {
        coverage.push({
          codeTransformResult: restoreCompiledCode(
            filename,
            compiled.lineLengths,
            compiled.data,
          ),
          result,
        });
      }
    }
    return coverage;
  }
}
