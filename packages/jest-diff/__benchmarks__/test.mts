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

import {Suite} from 'bench-node';
import {diff, diffStringsUnified} from 'jest-diff';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const suite = new Suite({reporter: createTableReporter('ms')});

// Deterministic, so that results from different builds are comparable.
const createRandom = (seed: number) => (max: number) => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed % max;
};

const getUsers = (n: number, percentChanged: number) => {
  const random = createRandom(1);
  return Array.from({length: n}, (_, i) => ({
    active: i % 3 === 0,
    address: {city: `city ${i % 10}`, zip: i},
    id: i,
    name: random(100) < percentChanged ? `changed ${i}` : `user ${i}`,
    roles: ['admin', 'editor'],
  }));
};

const getText = (length: number, seed: number) => {
  const random = createRandom(seed);
  return Array.from({length}, () => 'etaoin shrdlu\n'[random(14)]).join('');
};

const changeText = (text: string, percentChanged: number) => {
  const random = createRandom(3);
  return Array.from(text, char =>
    random(100) < percentChanged ? 'x' : char,
  ).join('');
};

const getNumbers = (n: number, start: number) =>
  Array.from({length: n}, (_, i) => start + i);

for (const n of [10, 200, 2000]) {
  const expected = getUsers(n, 0);
  for (const percent of [5, 50]) {
    const received = getUsers(n, percent);
    suite.add(`${n} objects, ${percent}% changed`, () => {
      diff(expected, received, {expand: false});
    });
  }
}

for (const n of [200, 2000]) {
  const expected = getNumbers(n, 0);
  const received = getNumbers(n, n);
  suite.add(`${n} numbers, nothing in common`, () => {
    diff(expected, received);
  });
}

for (const length of [100, 2000, 8000]) {
  const expected = getText(length, 1);
  const similar = changeText(expected, 2);
  const unrelated = getText(length, 2);
  suite.add(`${length} characters, 2% changed`, () => {
    diffStringsUnified(expected, similar);
  });
  suite.add(`${length} characters, unrelated`, () => {
    diffStringsUnified(expected, unrelated);
  });
}

await suite.run();
