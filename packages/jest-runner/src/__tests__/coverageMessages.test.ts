/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createEmptyTestResult} from '@jest/test-result';
import {packCoverage, unpackCoverage} from '../coverageMessages';

const range = {end: {column: 9, line: 1}, start: {column: 0, line: 1}};

const createFile = (path: string, hits: number, properties = {}) => ({
  path,
  // eslint-disable-next-line sort-keys
  b: {0: [hits, 0]},
  branchMap: {0: {loc: range, locations: [range, range], type: 'if'}},
  f: {0: hits},
  fnMap: {0: {decl: range, loc: range, name: 'sign'}},
  hash: `hash of ${path}`,
  s: {0: hits},
  statementMap: {0: range},
  ...properties,
});

const createResult = (...files: Array<ReturnType<typeof createFile>>) => ({
  ...createEmptyTestResult(),
  coverage: Object.fromEntries(files.map(file => [file.path, file])),
});

type Result = ReturnType<typeof createResult>;

const createWorker = () => {
  const sentIds = new Set<string>();
  return (result: Result): Result =>
    JSON.parse(JSON.stringify(packCoverage(result, sentIds)));
};

const createParent = () => {
  const received = new Map<string, string>();
  return (message: Result) => unpackCoverage(message, received);
};

test('sends the locations of a file once per worker', () => {
  const send = createWorker();
  const receive = createParent();
  const first = createResult(createFile('/a.js', 1));
  const second = createResult(createFile('/a.js', 2), createFile('/b.js', 3));

  const firstMessage = send(first);
  const secondMessage = send(second);

  expect(firstMessage).toStrictEqual(first);
  expect(secondMessage.coverage).toStrictEqual({
    '/a.js': {
      ...second.coverage['/a.js'],
      branchMap: null,
      fnMap: null,
      statementMap: null,
    },
    '/b.js': second.coverage['/b.js'],
  });
  expect(receive(firstMessage)).toStrictEqual(first);
  // The order of the properties is the same too
  expect(JSON.stringify(receive(secondMessage))).toBe(JSON.stringify(second));
});

test('adds locations that another worker has sent', () => {
  const sendFromFirst = createWorker();
  const sendFromSecond = createWorker();
  const receive = createParent();
  const results = [1, 2, 3, 4].map(hits =>
    createResult(createFile('/a.js', hits)),
  );

  expect([
    receive(sendFromFirst(results[0])),
    receive(sendFromSecond(results[1])),
    receive(sendFromFirst(results[2])),
    receive(sendFromSecond(results[3])),
  ]).toStrictEqual(results);
});

test('sends the source map of a file once', () => {
  const send = createWorker();
  const receive = createParent();
  const inputSourceMap = {mappings: 'AAAA', sources: ['a.ts'], version: 3};
  const results = [1, 2].map(hits =>
    createResult(createFile('/a.js', hits, {inputSourceMap})),
  );
  const messages = results.map(send);

  expect(messages[1].coverage['/a.js']).toHaveProperty('inputSourceMap', null);
  expect(messages.map(receive)).toStrictEqual(results);
});

test('keeps apart files that projects compile to different code', () => {
  const send = createWorker();
  const receive = createParent();
  const other = {hash: 'other', statementMap: {0: range, 1: range}};
  const results = [
    createResult(createFile('/a.js', 1)),
    createResult(createFile('/a.js', 2, other)),
    createResult(createFile('/a.js', 3)),
    createResult(createFile('/a.js', 4, other)),
  ];

  expect(results.map(send).map(receive)).toStrictEqual(results);
});

test('keeps apart files with the same hash', () => {
  const send = createWorker();
  const receive = createParent();
  const results = [1, 2].map(hits =>
    createResult(
      createFile('/a.js', hits, {hash: 'same'}),
      createFile('/b.js', hits, {hash: 'same', statementMap: {}}),
    ),
  );

  expect(results.map(send).map(receive)).toStrictEqual(results);
});

test('sends everything when the instrumenter adds no hash', () => {
  const send = createWorker();
  const receive = createParent();
  const results = [1, 2].map(hits =>
    createResult(createFile('/a.js', hits, {hash: undefined})),
  );
  const messages = results.map(send);

  expect(messages).toEqual(results);
  expect(messages.map(receive)).toEqual(results);
});

test('does not show a reporter the changes of another', () => {
  const send = createWorker();
  const receive = createParent();
  const results = [1, 2, 3].map(hits =>
    createResult(createFile('/a.js', hits)),
  );

  for (const result of results) {
    const received = receive(send(result)) as Result;
    expect(received).toStrictEqual(result);
    received.coverage['/a.js'].statementMap[0].start.line = 100;
  }
});

test('leaves out a file whose locations never arrived', () => {
  const send = createWorker();
  const receive = createParent();
  send(createResult(createFile('/a.js', 1)));

  const message = send(
    createResult(createFile('/a.js', 2), createFile('/b.js', 3)),
  );

  expect(Object.keys(receive(message).coverage!)).toEqual(['/b.js']);
});

test('returns results without coverage unchanged', () => {
  const result = createEmptyTestResult();

  expect(packCoverage(result, new Set())).toBe(result);
  expect(unpackCoverage(result, new Map())).toBe(result);
});
