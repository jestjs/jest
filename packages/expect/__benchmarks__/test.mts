/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what passing assertions and a failing `toBe` cost. A failure also
 * creates an error with a stack and a message, which adds up in code that
 * retries until an assertion passes. `expect()` creates functions for every
 * registered matcher, so each of these cases also runs with many custom
 * matchers, as a library like `jest-extended` adds.
 *
 * A passing `toThrow` with a shared cause, a failing `toEqual` of many
 * objects and a failing `toMatchObject` of a deep
 * object run only with the built-in matchers. The time of the `toEqual` goes to
 * the message, which `jest-matcher-utils`, `jest-diff` and `pretty-format`
 * create.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/expect/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import {Suite} from 'bench-node';
import {JestAssertionError, expect} from 'expect';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const CUSTOM_MATCHER_COUNT = 70;

const getUser = () => ({
  address: {city: 'Oslo', zip: 150},
  id: 1,
  name: 'user',
  roles: ['admin', 'editor'],
});

const user = getUser();
const sameUser = getUser();
const promise = Promise.resolve(1);

async function runSuite(matchers: string) {
  const suite = new Suite({reporter: false});

  suite.add(`toBe, ${matchers}`, () => {
    expect(1).toBe(1);
  });
  suite.add(`not.toBe, ${matchers}`, () => {
    expect(1).not.toBe(2);
  });
  suite.add(`resolves.toBe, ${matchers}`, async () => {
    await expect(promise).resolves.toBe(1);
  });
  suite.add(`toEqual, ${matchers}`, () => {
    expect(user).toEqual(sameUser);
  });
  suite.add(`toEqual with asymmetric matchers, ${matchers}`, () => {
    expect(user).toEqual(
      expect.objectContaining({id: expect.any(Number), name: 'user'}),
    );
  });
  suite.add(`failing toBe, ${matchers}`, () => {
    assert.throws(() => expect(1).toBe(2), JestAssertionError);
  });

  return suite.run();
}

const getUsers = (n: number) =>
  Array.from({length: n}, (_, id) => ({...getUser(), id}));

function getNestedObject(depth: number, name: string) {
  let value: Record<string, unknown> = {name};
  for (let id = 0; id < depth; id++) {
    value = {child: value, id};
  }
  return value;
}

async function runLargeInputsSuite() {
  const suite = new Suite({reporter: false});

  for (const n of [200, 8000]) {
    const received = getUsers(n);
    const expected = getUsers(n);
    expected[n / 2].name = 'other';

    suite.add(`failing toEqual, ${n} objects`, () => {
      assert.throws(
        () => expect(received).toEqual(expected),
        (error: Error) => error.message.includes('"name": "other"'),
      );
    });
  }

  for (const depth of [4, 12]) {
    const makeError = () => {
      let cause: object = {code: 'TIMEOUT'};
      for (let i = 0; i < depth; i++) {
        cause = {left: cause, right: cause};
      }
      return new Error('request failed', {cause});
    };
    const error = makeError();
    const expected = makeError();
    const fail = () => {
      throw error;
    };
    suite.add(`toThrow, shared cause ${depth} levels deep`, () => {
      expect(fail).toThrow(expected);
    });
  }

  const depth = 200;
  const received = getNestedObject(depth, 'user');
  const expected = getNestedObject(depth, 'other');
  suite.add(`failing toMatchObject, ${depth} levels deep`, () => {
    assert.throws(
      () => expect(received).toMatchObject(expected),
      JestAssertionError,
    );
  });

  return suite.run();
}

const builtInResults = await runSuite('built-in matchers');
const largeInputsResults = await runLargeInputsSuite();

const customMatchers: Parameters<typeof expect.extend>[0] = {};
for (let index = 0; index < CUSTOM_MATCHER_COUNT; index++) {
  customMatchers[`toBeCustom${index}`] = () => ({
    message: () => '',
    pass: true,
  });
}
// Matchers can't be removed again, so this suite has to run last.
expect.extend(customMatchers);
const customResults = await runSuite(`${CUSTOM_MATCHER_COUNT} custom matchers`);

createTableReporter('µs')([
  ...builtInResults,
  ...customResults,
  ...largeInputsResults,
]);
