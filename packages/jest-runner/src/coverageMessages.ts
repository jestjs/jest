/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {TestResult} from '@jest/test-result';

// Nearly all of the coverage of a file, and the same for each test file that
// loads it. Istanbul's `hash` is made from these.
const LOCATION_KEYS = [
  'statementMap',
  'fnMap',
  'branchMap',
  'inputSourceMap',
] as const;

type Locations = Partial<Record<(typeof LOCATION_KEYS)[number], unknown>>;
type FileCoverage = Locations & {hash?: string; path: string};
type Coverage = Record<string, FileCoverage>;

const getId = ({hash, path}: FileCoverage) => `${hash} ${path}`;

// Overwrites properties instead of leaving them out, to keep their order.
function replaceLocations(file: FileCoverage, locations: Locations) {
  const copy = {...file};
  for (const key of LOCATION_KEYS) {
    if (key in file) {
      copy[key] = locations[key] ?? null;
    }
  }
  return copy;
}

/**
 * Leaves out the locations that this worker has sent before, whose IDs are in
 * `sentIds`. They are `null` in the message.
 */
export function packCoverage(
  testResult: TestResult,
  sentIds: Set<string>,
): TestResult {
  if (!testResult.coverage) {
    return testResult;
  }

  const coverage: Coverage = {};
  for (const [key, file] of Object.entries(testResult.coverage as Coverage)) {
    const id = getId(file);
    coverage[key] = sentIds.has(id) ? replaceLocations(file, {}) : file;
    // Other instrumenters can leave the hash out.
    if (file.hash) {
      sentIds.add(id);
    }
  }
  return {...testResult, coverage: coverage as TestResult['coverage']};
}

/**
 * Adds the locations back. `received` has those of all workers, as JSON: it
 * takes much less memory than objects, and each result needs its own objects
 * because reporters can change them.
 */
export function unpackCoverage(
  testResult: TestResult,
  received: Map<string, string>,
): TestResult {
  if (!testResult.coverage) {
    return testResult;
  }

  const coverage: Coverage = {};
  for (const [key, file] of Object.entries(testResult.coverage as Coverage)) {
    const id = getId(file);
    const known = received.get(id);
    if (file.statementMap !== null) {
      coverage[key] = file;
      if (known === undefined && file.hash) {
        const {statementMap, fnMap, branchMap, inputSourceMap} = file;
        received.set(
          id,
          JSON.stringify({branchMap, fnMap, inputSourceMap, statementMap}),
        );
      }
    } else if (known !== undefined) {
      coverage[key] = replaceLocations(file, JSON.parse(known));
    }
    // Otherwise, sending the locations failed, and so did that test file.
  }
  return {...testResult, coverage: coverage as TestResult['coverage']};
}
