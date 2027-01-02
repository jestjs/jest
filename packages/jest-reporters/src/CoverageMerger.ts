/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import istanbulCoverage, {
  type CoverageMap,
  type CoverageMapData,
  type FileCoverageData,
  type Range,
} from 'istanbul-lib-coverage';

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

// Istanbul's merge has other rules for a file that no test has loaded (`all`),
// and also merges `bT` when branches are tracked by outcome.
const hasOnlyHits = (file: FileCoverageData) =>
  !('all' in file) && !('bT' in file);

// Istanbul's merge combines entries that share a location.
const hasSupportedLayout = (file: FileCoverageData) =>
  isComplete(file.s, file.statementMap) &&
  isComplete(file.f, file.fnMap) &&
  isComplete(file.b, file.branchMap) &&
  areUnique(Object.values(file.statementMap)) &&
  areUnique(Object.values(file.fnMap).map(({loc}) => loc)) &&
  areUnique(Object.values(file.branchMap).map(({locations}) => locations[0]));

const isSameRange = (a: Range, b: Range) =>
  a.start.line === b.start.line &&
  a.start.column === b.start.column &&
  a.end.line === b.end.line &&
  a.end.column === b.end.column;

// Returns `undefined` when `source` has other entries than `target`.
function addEntries<Hits, Item>(
  target: Record<string, Hits>,
  targetMap: Record<string, Item>,
  source: Record<string, Hits>,
  sourceMap: Record<string, Item>,
  getLocation: (item: Item) => Range,
  add: (a: Hits, b: Hits) => Hits,
): Record<string, Hits> | undefined {
  const sum: Record<string, Hits> = {};
  const entries = Object.entries(target);
  if (entries.length !== Object.keys(source).length) {
    return undefined;
  }
  for (const [key, hits] of entries) {
    if (
      !(key in source) ||
      !isSameRange(getLocation(targetMap[key]), getLocation(sourceMap[key]))
    ) {
      return undefined;
    }
    sum[key] = add(hits, source[key]);
  }
  return sum;
}

// Reporters may have kept the counts of `target`, so they aren't changed.
function addHits(target: FileCoverageData, source: FileCoverageData): boolean {
  const s = addEntries(
    target.s,
    target.statementMap,
    source.s,
    source.statementMap,
    location => location,
    (a, b) => a + b,
  );
  const f = addEntries(
    target.f,
    target.fnMap,
    source.f,
    source.fnMap,
    ({loc}) => loc,
    (a, b) => a + b,
  );
  const b = addEntries(
    target.b,
    target.branchMap,
    source.b,
    source.branchMap,
    ({locations}) => locations[0],
    (a, b) => a.map((hits, index) => hits + (b[index] || 0)),
  );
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
 * other hit counts. Istanbul's merge looks entries up by their location each
 * time, which is slow when many test files share many modules. When both sides
 * have the same entries under the same keys, adding up the counts gives the same
 * result.
 */
export default class CoverageMerger {
  private readonly _coverageMap: CoverageMap;
  // The files whose merged coverage has a supported layout. It stays supported,
  // because Istanbul's merge numbers the entries again.
  private readonly _supported = new Set<string>();

  constructor(coverageMap: CoverageMap) {
    this._coverageMap = coverageMap;
  }

  merge(coverage: CoverageMap | CoverageMapData): void {
    const other = istanbulCoverage.createCoverageMap(coverage);
    const rest: CoverageMapData = {};

    for (const key of other.files()) {
      const file = other.fileCoverageFor(key);

      if (!this._addHits(file.data)) {
        // Istanbul keeps this object and changes it, but other reporters have it too.
        rest[key] = {...file.data};
      }
    }

    this._coverageMap.merge(rest);
  }

  private _addHits(file: FileCoverageData): boolean {
    // Istanbul stores a file under its path, whatever its key is.
    const {path} = file;
    if (!hasOnlyHits(file) || !Object.hasOwn(this._coverageMap.data, path)) {
      return false;
    }
    const merged = this._coverageMap.fileCoverageFor(path).data;
    if (!hasOnlyHits(merged)) {
      return false;
    }
    if (!this._supported.has(path)) {
      if (!hasSupportedLayout(merged)) {
        return false;
      }
      this._supported.add(path);
    }
    return addHits(merged, file);
  }
}
