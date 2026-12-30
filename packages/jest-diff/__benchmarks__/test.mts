/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-diff/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import {Suite} from 'bench-node';
import {diff, diffStringsUnified} from 'jest-diff';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const suite = new Suite({reporter: createTableReporter('ms')});

// Deterministic, so that results from different builds are comparable.
const createRandom = (seed: number) => (max: number) => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed % max;
};

// The first item always changes, unless the percentage is 0.
const createIsChanged = (seed: number, percentChanged: number) => {
  const random = createRandom(seed);
  return (i: number) =>
    random(100) < percentChanged || (i === 0 && percentChanged > 0);
};

const getUsers = (n: number, percentChanged: number) => {
  const isChanged = createIsChanged(1, percentChanged);
  return Array.from({length: n}, (_, i) => ({
    active: i % 3 === 0,
    address: {city: `city ${i % 10}`, zip: i},
    id: i,
    name: isChanged(i) ? `changed ${i}` : `user ${i}`,
    roles: ['admin', 'editor'],
  }));
};

const getText = (length: number, seed: number) => {
  const random = createRandom(seed);
  return Array.from({length}, () => 'etaoin shrdlu\n'[random(14)]).join('');
};

const changeText = (text: string, percentChanged: number) => {
  const isChanged = createIsChanged(3, percentChanged);
  return Array.from(text, (char, i) => (isChanged(i) ? 'x' : char)).join('');
};

const getNumbers = (n: number, start: number) =>
  Array.from({length: n}, (_, i) => start + i);

const assertChanges = (result: string | null) => {
  assert.ok(result?.includes('+ Received'));
};

for (const n of [10, 200, 2000]) {
  const expected = getUsers(n, 0);
  for (const percent of [5, 50]) {
    const received = getUsers(n, percent);
    suite.add(`${n} objects, ${percent}% changed`, () => {
      assertChanges(diff(expected, received, {expand: false}));
    });
  }
}

// Lines that both sides have in a different order need a search for the longest
// common subsequence.
{
  const expected = getUsers(200, 0);
  const received = [...expected].reverse();
  suite.add('200 objects, reversed', () => {
    assertChanges(diff(expected, received, {expand: false}));
  });
}
{
  const [first, ...others] = getUsers(2000, 0);
  const expected = [first, ...others];
  const received = [...others, first];
  suite.add('2000 objects, first one moved to the end', () => {
    assertChanges(diff(expected, received, {expand: false}));
  });
}

for (const n of [200, 2000]) {
  const expected = getNumbers(n, 0);
  const received = getNumbers(n, n);
  suite.add(`${n} numbers, nothing in common`, () => {
    assertChanges(diff(expected, received));
  });
}

for (const length of [100, 2000, 8000]) {
  const expected = getText(length, 1);
  const similar = changeText(expected, 2);
  const unrelated = getText(length, 2);
  assert.notStrictEqual(similar, expected);
  suite.add(`${length} characters, 2% changed`, () => {
    assertChanges(diffStringsUnified(expected, similar));
  });
  suite.add(`${length} characters, unrelated`, () => {
    assertChanges(diffStringsUnified(expected, unrelated));
  });
}

await suite.run();
