/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  TraceMap,
  encodedMap,
  originalPositionFor,
} from '@jridgewell/trace-mapping';
import {createPathRemapper} from '../createPathRemapper';
import remapCompiledCode from '../remapCompiledCode';

const FUNCTION = 'function test() {}';

const remap = (
  code: string,
  {current = '/longer/repo', originalCode = 'original', saved = '/app'} = {},
) => {
  const start = code.indexOf(FUNCTION);
  const functions = [
    {
      functionName: '',
      isBlockCoverage: true,
      ranges: [{count: 1, endOffset: code.length, startOffset: 0}],
    },
    {
      functionName: 'test',
      isBlockCoverage: true,
      ranges: [
        {count: 2, endOffset: start + FUNCTION.length, startOffset: start},
      ],
    },
  ];
  const {results, transform} = remapCompiledCode(
    {
      id: 0,
      kind: 'v8',
      results: [{count: 3, functions: JSON.stringify(functions)}],
      transform: {code, originalCode},
      url: '/longer/repo/a.js',
    },
    createPathRemapper(saved, current),
  );
  const [script, test] = JSON.parse(results[0].functions);

  return {
    code: transform!.code,
    count: results[0].count,
    functionCode: transform!.code.slice(
      test.ranges[0].startOffset,
      test.ranges[0].endOffset,
    ),
    scriptRange: script.ranges[0],
  };
};

test('replaces the directory in the code and moves the ranges', () => {
  const {code, count, functionCode, scriptRange} = remap(
    `const file = "/app/a.js";\n${FUNCTION}\nconst other = '/app/b.js';\n`,
  );

  expect(code).toBe(
    `const file = "/longer/repo/a.js";\n${FUNCTION}\nconst other = '/longer/repo/b.js';\n`,
  );
  expect(count).toBe(3);
  expect(functionCode).toBe(FUNCTION);
  expect(scriptRange).toEqual({
    count: 1,
    endOffset: code.length,
    startOffset: 0,
  });
});

test('removes a blanked source map, also in the same directory', () => {
  const comment = '//# sourceMappingURL=data:';
  const {code, functionCode, scriptRange} = remap(
    `${FUNCTION}\n${comment}${' '.repeat(50)}\n`,
    {saved: '/longer/repo'},
  );

  expect(code).toBe(`${FUNCTION}\n${comment}\n`);
  expect(functionCode).toBe(FUNCTION);
  expect(scriptRange.endOffset).toBe(code.length);
});

test('moves the positions in the source map after a path', () => {
  const lines = [
    `run("/app/a.js", ${FUNCTION}, "/app/b.js", ${FUNCTION});`,
    FUNCTION,
  ];
  const columns = [0, lines[0].indexOf(FUNCTION), lines[0].lastIndexOf('f')];
  const {transform} = remapCompiledCode(
    {
      id: 0,
      kind: 'v8',
      results: [],
      transform: {
        code: lines.join('\n'),
        sourceMap: encodedMap(
          new TraceMap({
            mappings: [
              columns.map((column, index) => [column, 0, index, index]),
              [[0, 0, 3, 3]],
            ],
            names: [],
            sources: ['a.js'],
            sourcesContent: ['original'],
            version: 3,
          }),
        ),
      },
      url: '/longer/repo/a.js',
    },
    createPathRemapper('/app', '/longer/repo'),
  );

  const [firstLine] = transform!.code.split('\n', 1);
  const sourceMap = new TraceMap(transform!.sourceMap!);
  const getOriginalColumn = (line: number, column: number) =>
    originalPositionFor(sourceMap, {column, line}).column;

  expect(firstLine).toContain('"/longer/repo/b.js"');
  const first = firstLine.indexOf(FUNCTION);
  const last = firstLine.lastIndexOf('f');
  expect(getOriginalColumn(1, 0)).toBe(0);
  expect(getOriginalColumn(1, first - 1)).toBe(0);
  expect(getOriginalColumn(1, first)).toBe(1);
  expect(getOriginalColumn(1, last - 1)).toBe(1);
  expect(getOriginalColumn(1, last)).toBe(2);
  expect(getOriginalColumn(2, 0)).toBe(3);
});

test('keeps strings of the original code and of other directories', () => {
  const savedCode = `link("/app/login", "/app2/a.js", "src/app/a.js");\n${FUNCTION}`;

  expect(remap(savedCode, {originalCode: 'link("/app/login")'}).code).toBe(
    savedCode,
  );
});

test('replaces escaped Windows directories', () => {
  const {code, functionCode} = remap(
    String.raw`const files = ["C:\\a\\repo\\a.js", "c:/a/repo/b.js"];` +
      FUNCTION,
    {current: 'D:\\longer\\repo', saved: 'C:\\a\\repo'},
  );

  expect(code).toBe(
    String.raw`const files = ["D:\\longer\\repo\\a.js", "D:/longer/repo/b.js"];` +
      FUNCTION,
  );
  expect(functionCode).toBe(FUNCTION);
});
