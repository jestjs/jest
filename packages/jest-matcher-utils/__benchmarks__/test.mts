/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-matcher-utils/__benchmarks__/test.mts
 */

import {type BenchNode, Suite} from 'bench-node';
import {
  printDiffOrStringify,
  replaceMatchedToAsymmetricMatcher,
} from 'jest-matcher-utils';

const formatMilliseconds = (nanoseconds: number) =>
  (nanoseconds / 1e6).toFixed(3);

const report = (results: Array<BenchNode.BenchmarkResult>) => {
  console.log('| name | mean ms | min..max |');
  console.log('| :--- | ---: | :--- |');

  for (const {histogram, name, opsSec} of results) {
    const mean = formatMilliseconds(1e9 / opsSec!);
    const min = formatMilliseconds(histogram.min);
    const max = formatMilliseconds(histogram.max);
    console.log(`| ${name} | ${mean} | ${min}..${max} |`);
  }
};

const suite = new Suite({reporter: report});

class User {
  active: boolean;
  address: {city: string; zip: number};
  id: number;
  name: string;

  constructor(id: number, name: string) {
    this.active = id % 3 === 0;
    this.address = {city: `city ${id % 10}`, zip: id};
    this.id = id;
    this.name = name;
  }

  get label() {
    return `${this.id}: ${this.name}`;
  }
}

const getInstances = (n: number, name: string) =>
  Array.from({length: n}, (_, i) => new User(i, i === 0 ? name : `user ${i}`));

const getObjects = (n: number, name: string) =>
  getInstances(n, name).map(user => ({...user}));

for (const n of [10, 200, 2000, 8000]) {
  const expected = getObjects(n, 'expected');
  const received = getObjects(n, 'received');
  suite.add(`replace matchers, ${n} objects`, () => {
    replaceMatchedToAsymmetricMatcher(expected, received, [], []);
  });
}

{
  const expected = getInstances(200, 'expected');
  const received = getInstances(200, 'received');
  suite.add('replace matchers, 200 class instances', () => {
    replaceMatchedToAsymmetricMatcher(expected, received, [], []);
  });
}

{
  const expected = getObjects(200, 'expected');
  const received = getObjects(200, 'received');
  suite.add('print diff, 200 objects', () => {
    printDiffOrStringify(expected, received, 'Expected', 'Received', false);
  });
}

await suite.run();
