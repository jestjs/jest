/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures how `.each` turns a table into tests, which is mostly the cost of
 * the titles. The tests are only recorded, not run.
 *
 * Some cases run with 10 and with 1000 rows. If the larger one takes clearly
 * more than 100 times as long, a cost grows faster than the number of rows.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-each/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import {Suite} from 'bench-node';
import {bind} from 'jest-each';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

type Table = Parameters<ReturnType<typeof bind>>;

type Case = {
  lastTitle: string;
  name: string;
  rowCount: number;
  table: Table;
  title: string;
};

const suite = new Suite({reporter: createTableReporter('µs')});

function createTests(table: Table, title: string) {
  const tests: Array<{testFn: unknown; title: string}> = [];
  const each = bind((title, testFn) => {
    tests.push({testFn, title});
  });
  each(...table)(title, () => {});
  return tests;
}

function addCase({lastTitle, name, rowCount, table, title}: Case) {
  const tests = createTests(table, title);
  assert.strictEqual(tests.length, rowCount);
  assert.strictEqual(tests.at(-1)!.title, lastTitle);

  suite.add(`${name}, ${rowCount} rows`, () => {
    assert.strictEqual(createTests(table, title).length, rowCount);
  });
}

const createRows = <Row,>(
  rowCount: number,
  createRow: (index: number) => Row,
): Array<Row> => Array.from({length: rowCount}, (_, index) => createRow(index));

const getUser = (id: number) => ({
  active: id % 2 === 0,
  address: {city: `city ${id}`, zip: id},
  id,
  name: `user ${id}`,
});

const getUsers = (count: number) => createRows(count, getUser);

const getWideObject = (keyCount: number) =>
  Object.fromEntries(createRows(keyCount, index => [`key${index}`, index]));

function getCyclicObject(userCount: number) {
  const value: Record<string, unknown> = {users: getUsers(userCount)};
  value.self = value;
  return value;
}

// The arguments that a tagged template passes to its tag function.
function createTemplateTable(rowCount: number): Table {
  const values = getUsers(rowCount).flatMap(user => [
    user.name,
    user.id,
    user.address.city,
  ]);
  const strings = [
    '\n name | id | city \n',
    ...createRows(values.length - 1, () => ' | '),
    '\n',
  ];
  return [Object.assign(strings, {raw: strings}), ...values];
}

for (const rowCount of [10, 1000]) {
  const last = rowCount - 1;
  addCase({
    lastTitle: `user ${last} has id ${last}`,
    name: '%s and %i',
    rowCount,
    table: [createRows(rowCount, index => [`user ${index}`, index])],
    title: '%s has id %i',
  });
  addCase({
    lastTitle: `user ${last} lives in city ${last}`,
    name: '$variable and $nested.path',
    rowCount,
    table: [getUsers(rowCount)],
    title: '$name lives in $address.city',
  });
  addCase({
    lastTitle: `user ${last} lives in city ${last}`,
    name: 'tagged template',
    rowCount,
    table: createTemplateTable(rowCount),
    title: '$name lives in $city',
  });
}

addCase({
  lastTitle:
    'accepts {"active": false, "address": [Object], "id": 99, "name": "user 99"}',
  name: '%p of an object',
  rowCount: 100,
  table: [createRows(100, index => [getUser(index)])],
  title: 'accepts %p',
});
addCase({
  lastTitle:
    'accepts {"active":false,"address":{"city":"city 99","zip":99},"id":99,"name":"user 99"}',
  name: '%j of an object',
  rowCount: 100,
  table: [createRows(100, index => [getUser(index)])],
  title: 'accepts %j',
});

addCase({
  lastTitle: 'handles {"users": [Array]}',
  name: '%p that omits 1000 nested objects',
  rowCount: 10,
  table: [createRows(10, () => [{users: getUsers(1000)}])],
  title: 'handles %p',
});
addCase({
  lastTitle: 'handles [Circular]',
  name: '%j of 1000 objects before a cycle',
  rowCount: 10,
  table: [createRows(10, () => [getCyclicObject(1000)])],
  title: 'handles %j',
});
addCase({
  lastTitle: 'handles 9',
  name: '$variable of an object with 1000 other keys',
  rowCount: 10,
  table: [createRows(10, id => ({id, ...getWideObject(1000)}))],
  title: 'handles $id',
});

await suite.run();
