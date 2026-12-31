/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {EventEmitter} = require('events');
const {fail} = require('@jest/globals');

const emitter = new EventEmitter();

describe('tests', () => {
  beforeAll(() => {
    emitter.on('request', () => fail('from a listener'));
  });

  test('fails when the error is caught', () => {
    try {
      fail('expected a throw');
    } catch {}
  });

  test('fails after an await', async () => {
    await new Promise(resolve => setTimeout(resolve, 5));
    fail('later');
  });

  test('fails from a listener added in beforeAll', () => {
    emitter.emit('request');
  });

  test('passes', () => {});
});

describe('concurrent', () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  test.concurrent('slow one fails', async () => {
    await wait(50);
    fail('slow');
  });

  test.concurrent('fast one passes', async () => {
    await wait(5);
  });

  test.concurrent('last one passes', async () => {
    await wait(100);
  });
});
