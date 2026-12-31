/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures deep equality of equal values, which has to visit all of them. The
 * testers are those that `toEqual`, `toStrictEqual` and `toMatchObject` pass.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/expect-utils/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import {Suite} from 'bench-node';
import {
  type Tester,
  arrayBufferEquality,
  equals,
  iterableEquality,
  sparseArrayEquality,
  subsetEquality,
  typeEquality,
} from '@jest/expect-utils';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const toEqualTesters: Array<Tester> = [iterableEquality];
const toStrictEqualTesters: Array<Tester> = [
  iterableEquality,
  typeEquality,
  sparseArrayEquality,
  arrayBufferEquality,
];
const toMatchObjectTesters: Array<Tester> = [iterableEquality, subsetEquality];

const suite = new Suite({reporter: createTableReporter('µs')});

function addCase(
  name: string,
  createValue: () => unknown,
  testers = toEqualTesters,
  strictCheck = false,
) {
  // Two separate values, because identical ones are equal without a visit.
  const a = createValue();
  const b = createValue();
  suite.add(name, () => {
    assert.ok(equals(a, b, testers, strictCheck));
  });
}

const getUser = (id: number) => ({
  active: id % 3 === 0,
  address: {city: `city ${id % 10}`, zip: id},
  id,
  name: `user ${id}`,
  roles: ['admin', 'editor'],
});

const getUsers = (n: number) => Array.from({length: n}, (_, i) => getUser(i));

const getWideObject = (n: number) =>
  Object.fromEntries(Array.from({length: n}, (_, i) => [`key${i}`, i]));

function getNestedObject(depth: number) {
  let value: Record<string, unknown> = {};
  for (let i = 0; i < depth; i++) {
    value = {child: value};
  }
  return value;
}

function getNestedMap(depth: number) {
  let value = new Map<string, unknown>();
  for (let i = 0; i < depth; i++) {
    value = new Map([['child', value]]);
  }
  return value;
}

function getLinkedObjects(n: number) {
  const objects = Array.from({length: n}, (_, id): Record<string, unknown> => ({
    id,
  }));
  for (const from of objects) {
    for (const to of objects) {
      if (from !== to) {
        from[`object${to.id}`] = to;
      }
    }
  }
  return objects[0];
}

addCase('number', () => 1);
addCase('object', () => getUser(1));
addCase('1000 numbers', () => Array.from({length: 1000}, (_, i) => i));
addCase('buffer of 10000 bytes', () => Buffer.alloc(10_000, 1));
addCase('1000 objects', () => getUsers(1000));
addCase(
  '1000 objects, toStrictEqual',
  () => getUsers(1000),
  toStrictEqualTesters,
  true,
);
addCase(
  '1000 objects, toMatchObject',
  () => getUsers(1000),
  toMatchObjectTesters,
);
addCase('object with 1000 keys', () => getWideObject(1000));

for (const depth of [10, 100, 1000]) {
  addCase(`object, ${depth} levels deep`, () => getNestedObject(depth));
}

for (const depth of [10, 100]) {
  addCase(`map, ${depth} levels deep`, () => getNestedMap(depth));
}

for (const size of [10, 200]) {
  addCase(
    `map of ${size} objects`,
    () => new Map(getUsers(size).map(user => [user.id, user])),
  );
  // The keys are never identical, so each one is searched for.
  addCase(
    `map with ${size} objects as keys`,
    () => new Map(getUsers(size).map(user => [user, user.id])),
  );
  addCase(`set of ${size} objects`, () => new Set(getUsers(size)));
}

// The number of paths through the objects grows factorially, so keep `size` small.
for (const size of [4, 5]) {
  addCase(
    `${size} objects that link to each other, toMatchObject`,
    () => getLinkedObjects(size),
    toMatchObjectTesters,
  );
}

await suite.run();
