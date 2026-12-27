/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {JestEnvironment} from '@jest/environment';

type Coverage = JestEnvironment['global']['__coverage__'];
type FileCoverage = Coverage[string] & {hash?: string};

// The parts of a file's coverage that Istanbul's `hash` covers.
const HASHED_KEYS = new Set<string>([
  '_coverageSchema',
  'branchMap',
  'fnMap',
  'hash',
  'inputSourceMap',
  'path',
  'statementMap',
]);

// Shared by all test files in a worker.
const copiedFiles = new Map<string, FileCoverage>();

function copyFileCoverage(
  filePath: string,
  fileCoverage: FileCoverage,
): FileCoverage {
  const copied = copiedFiles.get(filePath);
  if (copied && copied.hash === fileCoverage.hash) {
    return Object.fromEntries(
      Object.entries(fileCoverage).map(([key, value]) => [
        key,
        HASHED_KEYS.has(key)
          ? copied[key as keyof FileCoverage]
          : structuredClone(value),
      ]),
    ) as FileCoverage;
  }

  const copy = structuredClone(fileCoverage);
  if (copy.hash !== undefined) {
    // Merging coverage replaces the properties of `copy`.
    copiedFiles.set(filePath, {...copy});
  }
  return copy;
}

// Only the hit counts of a file differ between test files, and its locations and
// source map are most of the data, so the copies share those.
export function copyCoverage(coverage: Coverage): Coverage {
  // Not set when no coverage was collected.
  return (
    coverage &&
    Object.fromEntries(
      Object.entries(coverage).map(([filePath, fileCoverage]) => [
        filePath,
        copyFileCoverage(filePath, fileCoverage as FileCoverage),
      ]),
    )
  );
}
