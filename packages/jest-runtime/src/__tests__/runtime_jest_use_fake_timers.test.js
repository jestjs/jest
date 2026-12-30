/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

let createRuntime;

describe('Runtime', () => {
  beforeEach(() => {
    createRuntime = require('createRuntime');
  });

  describe('jest.useFakeTimers', () => {
    it.each([
      [undefined],
      [{}],
      [{advanceTimers: true, doNotFake: ['nextTick'], now: 0, timerLimit: 10}],
      [{toFake: ['Date']}],
      [{legacyFakeTimers: true}],
    ])('accepts %j', async options => {
      const runtime = await createRuntime(__filename);
      const root = runtime.requireModule(runtime.__mockRootPath);

      root.jest.useFakeTimers(options);
      root.jest.useRealTimers();
    });

    it.each([
      [{toNotFake: ['Date']}, 'toNotFake'],
      [{shouldAdvanceTime: true}, 'shouldAdvanceTime'],
      ['modern', '0'],
    ])('rejects %j', async (options, name) => {
      const runtime = await createRuntime(__filename);
      const root = runtime.requireModule(runtime.__mockRootPath);

      expect(() => root.jest.useFakeTimers(options)).toThrow(
        `got an unknown option "${name}". The options are advanceTimers, doNotFake,`,
      );
    });

    it.each([
      {
        call: {toFake: ['Date']},
        faked: {Date: true, setTimeout: false},
        project: {doNotFake: ['nextTick']},
      },
      {
        call: {doNotFake: ['Date']},
        faked: {Date: false, setTimeout: true},
        project: {toFake: ['Date']},
      },
      {
        call: {toFake: []},
        faked: {Date: false, setTimeout: false},
        project: {doNotFake: ['nextTick']},
      },
      {
        call: {now: 0},
        faked: {Date: true, setTimeout: false},
        project: {toFake: ['Date']},
      },
    ])(
      'uses the list of the call $call with the project config $project',
      async ({call, faked, project}) => {
        const runtime = await createRuntime(__filename, {fakeTimers: project});
        const root = runtime.requireModule(runtime.__mockRootPath);
        const {global} = runtime._environment;
        const {Date, setTimeout} = global;

        root.jest.useFakeTimers(call);
        const result = {
          Date: global.Date !== Date,
          setTimeout: global.setTimeout !== setTimeout,
        };
        root.jest.useRealTimers();

        expect(result).toEqual(faked);
      },
    );

    it('uses the implementation from the project config', async () => {
      const runtime = await createRuntime(__filename, {
        fakeTimers: {legacyFakeTimers: true},
      });
      const root = runtime.requireModule(runtime.__mockRootPath);

      root.jest.useFakeTimers();
      // Only throws with legacy fake timers.
      expect(() => root.jest.getRealSystemTime()).toThrow('legacy');
      root.jest.useRealTimers();
    });

    it('keeps the current timers when it rejects a name', async () => {
      const runtime = await createRuntime(__filename);
      const root = runtime.requireModule(runtime.__mockRootPath);

      root.jest.useFakeTimers({legacyFakeTimers: true});
      expect(() => root.jest.useFakeTimers({doNotFake: ['foo']})).toThrow(
        'has an unknown name "foo"',
      );

      // Only throws with legacy fake timers.
      expect(() => root.jest.getRealSystemTime()).toThrow('legacy');
      root.jest.useRealTimers();
    });
  });
});
