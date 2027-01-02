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
      [undefined, {now: 1, toFake: ['Date']}],
      [{timerLimit: 5}, {now: 1, timerLimit: 5, toFake: ['Date']}],
      [{doNotFake: ['Date']}, {doNotFake: ['Date'], now: 1}],
    ])(
      'passes the call %j and the project config to a custom environment',
      async (call, expected) => {
        const runtime = await createRuntime(__filename, {
          fakeTimers: {now: 1, toFake: ['Date']},
        });
        const root = runtime.requireModule(runtime.__mockRootPath);
        const useFakeTimers = jest.fn();
        runtime._environment.fakeTimersModern = {useFakeTimers};

        root.jest.useFakeTimers(call);

        expect(useFakeTimers.mock.calls).toEqual([[expected]]);
      },
    );

    it.each([
      [{toFake: ['Date']}, {legacyFakeTimers: true}],
      [{legacyFakeTimers: true, toFake: ['Date']}, {}],
    ])(
      'rejects the call %j with the project config %j, which uses legacy timers',
      async (call, project) => {
        const runtime = await createRuntime(__filename, {fakeTimers: project});
        const root = runtime.requireModule(runtime.__mockRootPath);

        expect(() => root.jest.useFakeTimers(call)).toThrow(
          'The `toFake` option of fake timers does not work with legacy fake timers.',
        );
      },
    );

    it.each([
      ['doNotFake', false],
      ['toFake', true],
    ])(
      'uses the `%s` list of a test that mocks `includes`',
      async (option, isDateFaked) => {
        const runtime = await createRuntime(__filename);
        const root = runtime.requireModule(runtime.__mockRootPath);
        const {global} = runtime._environment;
        const {Date} = global;
        const includes = jest.fn(() => !isDateFaked);
        global.Array.prototype.includes = includes;

        root.jest.useFakeTimers({[option]: global.Array.of('Date')});
        const result = global.Date !== Date;
        root.jest.useRealTimers();

        expect(result).toBe(isDateFaked);
        expect(includes).not.toHaveBeenCalled();
      },
    );

    it.each([
      [{legacyFakeTimers: false, toFake: ['Date']}, {legacyFakeTimers: true}],
      [{legacyFakeTimers: true}, {toFake: ['Date']}],
    ])(
      'accepts the call %j with the project config %j',
      async (call, project) => {
        const runtime = await createRuntime(__filename, {fakeTimers: project});
        const root = runtime.requireModule(runtime.__mockRootPath);

        root.jest.useFakeTimers(call);
        root.jest.useRealTimers();
      },
    );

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
