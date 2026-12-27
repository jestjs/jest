/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/* eslint-disable import-x/default */
import istanbulCoverage, {
  type CoverageMap,
  type CoverageMapData,
  type FileCoverageData,
  type Range,
} from 'istanbul-lib-coverage';
/* eslint-enable import-x/default */

// The instrumenter also stores a hash of the file's locations. The types don't
// have that field.
type HashedFileCoverage = FileCoverageData & {hash?: string};

const locationKey = ({start, end}: Range) =>
  `${start.line}|${start.column}|${end.line}|${end.column}`;

const areUnique = (locations: Array<Range>) =>
  new Set(locations.map(locationKey)).size === locations.length;

// Istanbul numbers the merged entries from 0 and drops those without a count.
const isComplete = (hits: object, map: object) => {
  const keys = Object.keys(hits);
  return (
    keys.length === Object.keys(map).length &&
    keys.every((key, index) => key === String(index))
  );
};

// Istanbul's merge combines entries that share a location, and also merges
// `bT` when branches are tracked by outcome.
const hasSupportedLayout = (file: FileCoverageData) =>
  !('bT' in file) &&
  isComplete(file.s, file.statementMap) &&
  isComplete(file.f, file.fnMap) &&
  isComplete(file.b, file.branchMap) &&
  areUnique(Object.values(file.statementMap)) &&
  areUnique(Object.values(file.fnMap).map(({loc}) => loc)) &&
  areUnique(Object.values(file.branchMap).map(({locations}) => locations[0]));

const addCounts = (a: number, b: number) => a + b;
const addBranchCounts = (a: Array<number>, b: Array<number>) =>
  a.map((count, index) => count + b[index]);

// Returns `undefined` when `source` has counts for other entries.
function addEntries<T>(
  target: Record<string, T>,
  source: Record<string, T>,
  add: (a: T, b: T) => T,
): Record<string, T> | undefined {
  const sum: Record<string, T> = {};
  const entries = Object.entries(target);
  if (entries.length !== Object.keys(source).length) {
    return undefined;
  }
  for (const [key, count] of entries) {
    if (!(key in source)) {
      return undefined;
    }
    sum[key] = add(count, source[key]);
  }
  return sum;
}

// Reporters may have kept the counts of `target`, so they aren't changed.
function addHits(target: FileCoverageData, source: FileCoverageData): boolean {
  const s = addEntries(target.s, source.s, addCounts);
  const f = addEntries(target.f, source.f, addCounts);
  const b = addEntries(target.b, source.b, addBranchCounts);
  if (!s || !f || !b) {
    return false;
  }
  Object.assign(target, {b, f, s});
  return true;
}

/**
 * Merges the coverage of each test file into `coverageMap`.
 *
 * Test files that load the same module report the same locations for it, with
 * other hit counts. Istanbul's merge compares every location each time, which
 * is slow when many test files share many modules. When the hash shows that the
 * locations are the same, adding up the counts gives the same result.
 */
export default class CoverageMerger {
  private readonly _coverageMap: CoverageMap;
  // `undefined` for files that Istanbul has to merge.
  private readonly _hashes = new Map<string, string | undefined>();
  private readonly _checked = new Set<string>();

  constructor(coverageMap: CoverageMap) {
    this._coverageMap = coverageMap;
  }

  merge(coverage: CoverageMap | CoverageMapData): void {
    const other = istanbulCoverage.createCoverageMap(coverage);
    const rest: CoverageMapData = {};

    for (const key of other.files()) {
      const file = other.fileCoverageFor(key);
      // Istanbul stores the file under this path, whatever its key is.
      const {path} = file;
      const {hash} = file.data as HashedFileCoverage;

      if (!this._hashes.has(path)) {
        this._hashes.set(path, hash);
        rest[key] = file;
      } else if (
        !this._checkLayout(path, hash) ||
        !addHits(this._coverageMap.fileCoverageFor(path).data, file.data)
      ) {
        this._hashes.set(path, undefined);
        rest[key] = file;
      }
    }

    this._coverageMap.merge(rest);
  }

  // The layout of a file is only checked the first time its hash matches.
  private _checkLayout(path: string, hash: string | undefined): boolean {
    if (hash === undefined || this._hashes.get(path) !== hash) {
      return false;
    }
    if (!this._checked.has(path)) {
      this._checked.add(path);
      return hasSupportedLayout(this._coverageMap.fileCoverageFor(path).data);
    }
    return true;
  }
}
