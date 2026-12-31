/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {hash} from 'node:crypto';
import type {RawCoverage} from '@jest/reporters';
import type {TestResult} from '@jest/test-result';

type FileCoverageData = Extract<RawCoverage, {kind: 'istanbul'}>['data'];
type V8RawCoverage = Extract<RawCoverage, {kind: 'v8'}>;

/** What Istanbul saves about a file, except how often its code ran. */
export type CoverageLayout = Omit<FileCoverageData, 'b' | 'f' | 's'>;

/** The coverage of one test file, as references to other records. */
export type SavedTestCoverage =
  | {files: Array<[layout: number, hits: number]>; kind: 'istanbul'}
  | {kind: 'v8'; results: Array<[script: number, result: number]>};

export type IstanbulRecord =
  | {layout: CoverageLayout; type: 'istanbul-layout'}
  /** `hits` stays serialized, because there can be many of them. */
  | {hits: string; type: 'istanbul-hits'}
  | {hits: string; layout: number; type: 'istanbul-coverage'};

function splitCoverage(data: FileCoverageData) {
  // `bT` is only there if Istanbul also tracks the outcome of branches
  const {b, bT, f, s, ...layout} = data as FileCoverageData & {bT?: unknown};
  return {hits: JSON.stringify({b, bT, f, s}), layout};
}

const joinCoverage = (layout: CoverageLayout, hits: string): FileCoverageData =>
  ({...layout, ...JSON.parse(hits)}) as FileCoverageData;

// Large projects have many of these strings, so only their digests are kept.
const getDigest = (serialized: string) => hash('sha256', serialized, 'base64');

// The hash of `istanbul-lib-instrument` covers all locations.
function getLayoutKey(layout: CoverageLayout): string {
  const {hash: layoutHash} = layout as {hash?: string};
  return layoutHash === undefined
    ? getDigest(JSON.stringify(layout))
    : `${layout.path}\0${layoutHash}`;
}

/** Writes equal locations and equal hits of a source file only once. */
export class IstanbulCoverageWriter {
  private readonly _hits: Map<string, number>;
  private readonly _layouts: Map<string, {digest: string; index: number}>;
  private readonly _write: (record: IstanbulRecord) => void;

  constructor(write: (record: IstanbulRecord) => void) {
    this._hits = new Map();
    this._layouts = new Map();
    this._write = write;
  }

  writeTestCoverage(
    coverage: NonNullable<TestResult['coverage']>,
  ): SavedTestCoverage {
    const files = Object.values(coverage).map(
      (file): [layout: number, hits: number] => {
        const {hits, layout} = splitCoverage(file as FileCoverageData);
        return [this._writeLayout(layout), this._writeHits(hits)];
      },
    );

    return {files, kind: 'istanbul'};
  }

  /** Returns `false` if the locations are not the same as in a test file. */
  writeTotal(data: FileCoverageData): boolean {
    const {hits, layout} = splitCoverage(data);
    const known = this._layouts.get(getLayoutKey(layout));
    // Istanbul can number the locations again when it merges coverage
    if (!known || known.digest !== getDigest(JSON.stringify(layout))) {
      return false;
    }

    this._write({hits, layout: known.index, type: 'istanbul-coverage'});
    return true;
  }

  private _writeLayout(layout: CoverageLayout): number {
    const key = getLayoutKey(layout);
    let known = this._layouts.get(key);
    if (!known) {
      known = {
        digest: getDigest(JSON.stringify(layout)),
        index: this._layouts.size,
      };
      this._layouts.set(key, known);
      this._write({layout, type: 'istanbul-layout'});
    }
    return known.index;
  }

  private _writeHits(hits: string): number {
    const digest = getDigest(hits);
    let index = this._hits.get(digest);
    if (index === undefined) {
      index = this._hits.size;
      this._hits.set(digest, index);
      this._write({hits, type: 'istanbul-hits'});
    }
    return index;
  }
}

export const getOriginalCode = ({
  code,
  originalCode,
  sourceMap,
}: NonNullable<V8RawCoverage['transform']>): string =>
  originalCode ?? sourceMap?.sourcesContent?.[0] ?? code;

/** Rebuilds what reporters get for a test file from the records of a shard. */
export class TestCoverageReader {
  private readonly _hits: Array<string>;
  private readonly _layouts: Array<CoverageLayout>;
  private readonly _scripts: Map<number, V8RawCoverage>;

  constructor() {
    this._hits = [];
    this._layouts = [];
    this._scripts = new Map();
  }

  addHits(hits: string): void {
    this._hits.push(hits);
  }

  addLayout(layout: CoverageLayout): void {
    this._layouts.push(layout);
  }

  addScript(script: V8RawCoverage): void {
    this._scripts.set(script.id, script);
  }

  readTotal(layout: number, hits: string): RawCoverage {
    return {
      data: joinCoverage(this._layouts[layout], hits),
      kind: 'istanbul',
    };
  }

  readTestCoverage(
    saved: SavedTestCoverage,
  ): Pick<TestResult, 'coverage' | 'v8Coverage'> {
    if (saved.kind === 'istanbul') {
      return {
        coverage: Object.fromEntries(
          saved.files.map(([layout, hits]) => {
            const data = joinCoverage(this._layouts[layout], this._hits[hits]);
            return [data.path, data];
          }),
        ),
      };
    }

    return {
      v8Coverage: saved.results.flatMap(([scriptId, result]) => {
        const script = this._scripts.get(scriptId);
        // Not saved if its source map is broken
        return script ? [this._readV8Result(script, result)] : [];
      }),
    };
  }

  private _readV8Result(
    {id, results, transform, url}: V8RawCoverage,
    result: number,
  ): NonNullable<TestResult['v8Coverage']>[number] {
    const codeTransformResult = transform && {
      code: transform.code,
      originalCode: getOriginalCode(transform),
      // The path is on the machine that ran the shard
      sourceMap: transform.sourceMap,
      sourceMapPath: null,
    };

    return {
      codeTransformResult,
      result: {
        functions: JSON.parse(results[result].functions),
        scriptId: String(id),
        url,
      },
    };
  }
}
