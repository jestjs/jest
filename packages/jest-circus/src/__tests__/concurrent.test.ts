/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {runTest} from '../__mocks__/testUtils';

test('{before,after}All + concurrent', () => {
  const {stdout} = runTest(`
    const {setTimeout} = require('timers/promises')

    beforeAll(async () => await setTimeout(100));
    afterAll(async () => await setTimeout(100));
    test.concurrent('one', () => {
      console.log('hello one');
      throw new Error('kentucky')
    });
  `);

  expect(stdout).toMatchSnapshot();
});

test('describe + {before,after}All + concurrent', () => {
  const {stdout} = runTest(`
    const {setTimeout} = require('timers/promises')

    describe('describe', () => {
      beforeAll(async () => await setTimeout(100));
      afterAll(async () => await setTimeout(100));
      test.concurrent('one', () => {
        throw new Error('kentucky')
      });
      test.concurrent('two', () => {
        throw new Error('kentucky')
      });
    })
  `);

  expect(stdout).toMatchSnapshot();
});

test('describe + {before,after}All + concurrent multiple times', () => {
  const {stdout} = runTest(`
    const {setTimeout} = require('timers/promises')

    describe('describe1', () => {
      beforeAll(async () => await setTimeout(100));
      afterAll(async () => await setTimeout(100));
      test.concurrent('one', () => {
        throw new Error('kentucky')
      });
      test.concurrent('two', () => {});
    })
    describe('describe2', () => {
      beforeAll(async () => await setTimeout(100));
      afterAll(async () => await setTimeout(100));
      test.concurrent('one', () => {
        throw new Error('kentucky')
      });
      test.concurrent('two', () => {});
    })
  `);

  expect(stdout).toMatchSnapshot();
});

test('describe + concurrent & non concurrent', () => {
  const {stdout} = runTest(`
    const {setTimeout} = require('timers/promises')

    describe('describe', () => {
      beforeAll(async () => await setTimeout(100));
      afterAll(async () => await setTimeout(100));

      test.concurrent('one', () => {});
      test.concurrent('two', () => {});

      test('three', () => {});

      test.concurrent('four', () => {});

      test('five', () => {});

      test.concurrent('six', () => {});
      test.concurrent('seven', () => {});
    })
  `);

  expect(stdout).toMatchSnapshot();
});

test('Execute concurrent as a single sequential unit in each describe', () => {
  const {stdout} = runTest(`
    describe('foo', () => {
      beforeAll(() => {});
      afterAll(() => {});
      test.concurrent('A', () => {});
      test.concurrent('B', () => {});
      test('C', () => {});
      describe('bar', () => {
        beforeAll(() => {});
        afterAll(() => {});
        test.concurrent('D', () => {});
        test.concurrent('E', () => {});
        test('F', () => {});
      });
      describe('qux', () => {
        beforeAll(() => {});
        afterAll(() => {});
        test.concurrent('G', () => {});
        test.concurrent('H', () => {});
        test('I', () => {});
      });
    });
  `);

  expect(stdout).toMatchSnapshot();
});

test('{before,after}Each hooks run around each concurrent test', () => {
  const {stdout} = runTest(`
    const {setTimeout} = require('timers/promises');

    beforeEach(async function () {
      this.calls = ['beforeEach'];
      await setTimeout(10);
    });
    afterEach(function () {
      this.calls.push('afterEach');
      console.log('calls: ' + this.calls.join(' > '));
    });

    describe('describe', () => {
      beforeEach(function () { this.calls.push('nested beforeEach'); });
      afterEach(function () { this.calls.push('nested afterEach'); });

      test.concurrent('one', async function () { this.calls.push('one'); });
      test.concurrent('two', async function () { this.calls.push('two'); });
    });
  `);

  expect(stdout.split('\n').filter(line => line.startsWith('calls:'))).toEqual([
    'calls: beforeEach > nested beforeEach > one > nested afterEach > afterEach',
    'calls: beforeEach > nested beforeEach > two > nested afterEach > afterEach',
  ]);
});

test('concurrent tests can run the same hook with a done callback at once', () => {
  const {stdout} = runTest(`
    beforeEach(done => { setTimeout(done, 10); });
    afterEach(done => { setTimeout(done, 10); });
    test.concurrent('one', async () => {});
    test.concurrent('two', async () => {});
  `);

  expect(stdout.match(/hook_success: (before|after)Each/g)).toHaveLength(4);
  expect(stdout).not.toContain('hook_failure');
});

test('a failing beforeEach hook only affects its own concurrent test', () => {
  const {stdout} = runTest(`
    let calls = 0;
    beforeEach(() => {
      if (++calls === 1) {
        throw new Error('kentucky');
      }
    });
    test.concurrent('one', async () => { console.log('one ran'); });
    test.concurrent('two', async () => { console.log('two ran'); });
  `);

  expect(stdout.match(/hook_failure/g)).toHaveLength(1);
  expect(stdout).not.toContain('one ran');
  expect(stdout).toContain('two ran');
  expect(stdout).toContain('test_fn_success: two');
});
