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

// The instrumenter hashes a file's locations, which the types leave out.
type HashedFileCoverage = FileCoverageData & {hash?: string};

const locationKey = ({start, end}: Range) =>
  `${start.line}|${start.column}|${end.line}|${end.column}`;

const areUnique = (locations: Array<Range>) =>
  new Set(locations.map(locationKey)).size === locations.length;

// Istanbul's merge combines entries that share a location, and also merges
// `bT` when branches are tracked by outcome.
const canAddHits = (file: FileCoverageData) =>
  !('bT' in file) &&
  areUnique(Object.values(file.statementMap)) &&
  areUnique(Object.values(file.fnMap).map(({loc}) => loc)) &&
  areUnique(Object.values(file.branchMap).map(({locations}) => locations[0]));

function addHits(target: FileCoverageData, source: FileCoverageData) {
  for (const [key, value] of Object.entries(source.s)) {
    target.s[key] += value;
  }
  for (const [key, value] of Object.entries(source.f)) {
    target.f[key] += value;
  }
  for (const [key, counts] of Object.entries(source.b)) {
    target.b[key] = target.b[key].map((hits, index) => hits + counts[index]);
  }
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

    for (const path of other.files()) {
      const file = other.fileCoverageFor(path);
      const {hash} = file.data as HashedFileCoverage;

      if (!this._hashes.has(path)) {
        this._hashes.set(path, hash);
        rest[path] = file;
      } else if (this._canAddHits(path, hash)) {
        addHits(this._coverageMap.fileCoverageFor(path).data, file.data);
      } else {
        this._hashes.set(path, undefined);
        rest[path] = file;
      }
    }

    this._coverageMap.merge(rest);
  }

  private _canAddHits(path: string, hash: string | undefined): boolean {
    if (hash === undefined || this._hashes.get(path) !== hash) {
      return false;
    }
    if (!this._checked.has(path)) {
      this._checked.add(path);
      return canAddHits(this._coverageMap.fileCoverageFor(path).data);
    }
    return true;
  }
}
