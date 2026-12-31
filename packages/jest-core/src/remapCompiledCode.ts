/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  type EncodedSourceMap,
  type SourceMapSegment,
  TraceMap,
  decodedMappings,
  encodedMappings,
} from '@jridgewell/trace-mapping';
import type {RawCoverage} from '@jest/reporters';
import type {PathRemapper} from './createPathRemapper';
import {getOriginalCode} from './testCoverage';

type V8RawCoverage = Extract<RawCoverage, {kind: 'v8'}>;
type V8Function = {ranges: Array<{endOffset: number; startOffset: number}>};
type Edit = {end: number; replacement: string; start: number};

// `CoverageReporter` blanks inline source maps, but keeps their length, which
// depends on the paths in the map.
const BLANKED_SOURCE_MAP = /(?<=\/\/# sourceMappingURL=data:) +(?=[\r\n]*$)/;

function findEdits(
  code: string,
  originalCode: string,
  {findCodePaths}: PathRemapper,
): Array<Edit> {
  const edits = findCodePaths(code)
    // Strings that the author wrote are the same in every directory
    .filter(({text}) => !originalCode.includes(text))
    .map(({index, replacement, text}) => ({
      end: index + text.length,
      replacement,
      start: index,
    }));

  const sourceMap = BLANKED_SOURCE_MAP.exec(code);
  if (sourceMap) {
    const start = sourceMap.index;
    edits.push({end: start + sourceMap[0].length, replacement: '', start});
  }

  return edits;
}

function applyEdits(code: string, edits: Array<Edit>): string {
  let result = '';
  let position = 0;
  for (const {end, replacement, start} of edits) {
    result += code.slice(position, start) + replacement;
    position = end;
  }
  return result + code.slice(position);
}

function shiftOffset(offset: number, edits: Array<Edit>): number {
  let shift = 0;
  for (const {end, replacement, start} of edits) {
    if (offset <= start) {
      break;
    }
    if (offset < end) {
      return start + shift;
    }
    shift += replacement.length - (end - start);
  }
  return offset + shift;
}

function shiftFunctions(functions: string, edits: Array<Edit>): string {
  const parsed: Array<V8Function> = JSON.parse(functions);
  for (const {ranges} of parsed) {
    for (const range of ranges) {
      range.startOffset = shiftOffset(range.startOffset, edits);
      range.endOffset = shiftOffset(range.endOffset, edits);
    }
  }
  return JSON.stringify(parsed);
}

function shiftSourceMap(
  sourceMap: EncodedSourceMap,
  code: string,
  edits: Array<Edit>,
): EncodedSourceMap {
  // The blanked source map is at the end of the code, so nothing follows it
  const pathEdits = edits.filter(({replacement}) => replacement !== '');
  if (pathEdits.length === 0 || !sourceMap.mappings) {
    return sourceMap;
  }

  const lines = code.split('\n');
  let lineStart = 0;
  const mappings = decodedMappings(new TraceMap(sourceMap)).map(
    (segments, index) => {
      const start = lineStart;
      const shiftedStart = shiftOffset(start, pathEdits);
      lineStart += (lines[index]?.length ?? 0) + 1;

      return segments.map(
        ([column, ...original]) =>
          [
            shiftOffset(start + column, pathEdits) - shiftedStart,
            ...original,
          ] as SourceMapSegment,
      );
    },
  );

  return {
    ...sourceMap,
    mappings: encodedMappings(new TraceMap({...sourceMap, mappings})),
  };
}

/**
 * Makes the compiled code the same for every checkout directory, because V8
 * coverage can only be merged for the same code.
 */
export default function remapCompiledCode(
  coverage: V8RawCoverage,
  remapper: PathRemapper,
): V8RawCoverage {
  const {results, transform} = coverage;
  if (!transform) {
    return coverage;
  }

  const {code, sourceMap} = transform;
  const edits = findEdits(code, getOriginalCode(transform), remapper);
  if (edits.length === 0) {
    return coverage;
  }

  return {
    ...coverage,
    results: results.map(({count, functions}) => ({
      count,
      functions: shiftFunctions(functions, edits),
    })),
    transform: {
      ...transform,
      code: applyEdits(code, edits),
      // Left out when it was equal to the code, which is different now
      originalCode:
        transform.originalCode ??
        (sourceMap?.sourcesContent?.[0] == null ? code : undefined),
      sourceMap: sourceMap && shiftSourceMap(sourceMap, code, edits),
    },
  };
}
