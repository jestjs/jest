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

import * as assert from 'node:assert';
import {Suite} from 'bench-node';
import {expect} from 'expect';
import {
  printDiffOrStringify,
  replaceMatchedToAsymmetricMatcher,
} from 'jest-matcher-utils';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const suite = new Suite({reporter: createTableReporter('ms')});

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

const assertCopied = (
  received: Array<unknown>,
  {replacedReceived}: {replacedReceived: unknown},
) => {
  const copy = replacedReceived as Array<unknown>;
  assert.strictEqual(copy.length, received.length);
  assert.notStrictEqual(copy.at(-1), received.at(-1));
};

for (const n of [10, 200, 2000, 8000]) {
  const expected = getObjects(n, 'expected');
  const received = getObjects(n, 'received');
  suite.add(`replace matchers, ${n} objects`, () => {
    assertCopied(
      received,
      replaceMatchedToAsymmetricMatcher(expected, received),
    );
  });
}

{
  const anyNumber = expect.any(Number);
  const expected = getObjects(200, 'expected').map(user => ({
    ...user,
    address: expect.objectContaining({zip: anyNumber}),
    id: anyNumber,
  }));
  const received = getObjects(200, 'received');
  suite.add('replace matchers, 200 objects with 2 matchers each', () => {
    const {replacedReceived} = replaceMatchedToAsymmetricMatcher(
      expected,
      received,
    );
    const lastUser = (replacedReceived as Array<{id: unknown}>).at(-1);
    assert.notStrictEqual(typeof lastUser?.id, 'number');
  });
}

{
  const expected = getInstances(200, 'expected');
  const received = getInstances(200, 'received');
  suite.add('replace matchers, 200 class instances', () => {
    assertCopied(
      received,
      replaceMatchedToAsymmetricMatcher(expected, received),
    );
  });
}

{
  const expected = getObjects(200, 'expected');
  const received = getObjects(200, 'received');
  suite.add('print diff, 200 objects', () => {
    const message = printDiffOrStringify(
      expected,
      received,
      'Expected',
      'Received',
      false,
    );
    assert.ok(message.includes('"name": "received"'));
  });
}

await suite.run();
