/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {runInContext} from 'vm';
import type {EnvironmentContext} from '@jest/environment';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import NodeEnvironment from '../';

const context: EnvironmentContext = {
  console,
  docblockPragmas: {},
  testPath: __filename,
};

describe('NodeEnvironment', () => {
  it('uses a copy of the process object', () => {
    const testEnvConfig = {
      globalConfig: makeGlobalConfig(),
      projectConfig: makeProjectConfig(),
    };
    const env1 = new NodeEnvironment(testEnvConfig, context);
    const env2 = new NodeEnvironment(testEnvConfig, context);

    expect(env1.global.process).not.toBe(env2.global.process);
  });

  it('exposes process.on', () => {
    const env1 = new NodeEnvironment(
      {
        globalConfig: makeGlobalConfig(),
        projectConfig: makeProjectConfig(),
      },
      context,
    );

    expect(env1.global.process.on).not.toBeNull();
  });

  it('exposes global.global', () => {
    const env1 = new NodeEnvironment(
      {
        globalConfig: makeGlobalConfig(),
        projectConfig: makeProjectConfig(),
      },
      context,
    );

    expect(env1.global.global).toBe(env1.global);
  });

  it('should configure setTimeout/setInterval to use the node api', () => {
    const env1 = new NodeEnvironment(
      {
        globalConfig: makeGlobalConfig(),
        projectConfig: makeProjectConfig(),
      },
      context,
    );

    env1.fakeTimers!.useFakeTimers();

    const timer1 = env1.global.setTimeout(() => {}, 0);
    const timer2 = env1.global.setInterval(() => {}, 0);

    for (const timer of [timer1, timer2]) {
      expect(timer.id).toBeDefined();
      expect(typeof timer.ref).toBe('function');
      expect(typeof timer.unref).toBe('function');
    }
  });

  it('has modern fake timers implementation', () => {
    const env = new NodeEnvironment(
      {
        globalConfig: makeGlobalConfig(),
        projectConfig: makeProjectConfig(),
      },
      context,
    );

    expect(env.fakeTimersModern).toBeDefined();
  });

  it.each(['FormData', 'Headers', 'Request', 'Response', 'WebSocket'] as const)(
    'exposes the host `%s`',
    name => {
      const env = new NodeEnvironment(
        {globalConfig: makeGlobalConfig(), projectConfig: makeProjectConfig()},
        context,
      );

      expect(runInContext(name, env.context!)).toBe(globalThis[name]);
    },
  );

  test('TextEncoder references the same global Uint8Array constructor', () => {
    expect(new TextEncoder().encode('abc')).toBeInstanceOf(Uint8Array);
  });
});

describe('globals cleanup', () => {
  const makeEnvironment = (globalsCleanup?: string) =>
    new NodeEnvironment(
      {
        globalConfig: makeGlobalConfig(),
        projectConfig: makeProjectConfig({
          testEnvironmentOptions: {globalsCleanup},
        }),
      },
      context,
    );

  it.each(['on', 'soft', 'off'])(
    'leaves host globals intact after teardown in %s mode',
    async globalsCleanup => {
      const env = makeEnvironment(globalsCleanup);

      await env.teardown();

      expect(typeof process.nextTick).toBe('function');
      expect(typeof console.log).toBe('function');
      expect(typeof Object.prototype.hasOwnProperty).toBe('function');
      expect(typeof Reflect.get).toBe('function');
    },
  );

  it.each([
    ['off', 'on', 0],
    ['on', 'off', 1],
    // `soft` keeps the property, but reading it warns.
    ['on', undefined, 1],
    ['off', undefined, 1],
  ])(
    'after a file in %s mode, uses the %s mode of the next file',
    async (first, second, remaining) => {
      const emitWarning = jest
        .spyOn(process, 'emitWarning')
        .mockImplementation(() => {});
      try {
        await makeEnvironment(first).teardown();

        const env = makeEnvironment(second);
        const value = runInContext(
          'globalThis.probe = {foo: 1}',
          env.getVmContext()!,
        );
        await env.teardown();

        expect(Object.keys(value)).toHaveLength(remaining);
        void value.foo;
        expect(emitWarning).toHaveBeenCalledTimes(second === undefined ? 1 : 0);
      } finally {
        emitWarning.mockRestore();
      }
    },
  );
});

describe('globals cleanup of environments that exist at the same time', () => {
  it.each([
    ['off', 'on', 1, 0],
    ['on', 'off', 0, 1],
  ])(
    'uses the mode of each: %s and %s',
    async (firstMode, secondMode, ...remaining) => {
      const environments = [firstMode, secondMode].map(
        globalsCleanup =>
          new NodeEnvironment(
            {
              globalConfig: makeGlobalConfig(),
              projectConfig: makeProjectConfig({
                testEnvironmentOptions: {globalsCleanup},
              }),
            },
            context,
          ),
      );
      const values = environments.map(env =>
        runInContext('globalThis.probe = {foo: 1}', env.getVmContext()!),
      );

      for (const env of environments) {
        await env.teardown();
      }

      expect(values.map(value => Object.keys(value).length)).toEqual(remaining);
    },
  );
});

describe('globals cleanup in on mode', () => {
  const deletionModeSymbol = Symbol.for('$$jest-deletion-mode');
  let previousMode: unknown;
  let env: NodeEnvironment;

  beforeEach(() => {
    previousMode = Reflect.get(globalThis, deletionModeSymbol);
    env = new NodeEnvironment(
      {
        globalConfig: makeGlobalConfig(),
        projectConfig: makeProjectConfig({
          testEnvironmentOptions: {globalsCleanup: 'on'},
        }),
      },
      context,
    );
  });

  afterEach(() => {
    Reflect.set(globalThis, deletionModeSymbol, previousMode);
  });

  it.each([
    ['a plain object', '({foo: 1})'],
    ['an array', '[1]'],
    ['a class instance', 'new (class { foo = 1; })()'],
    ['a function', 'Object.assign(() => {}, {foo: 1})'],
  ])('deletes the properties of %s created in the sandbox', async (_, code) => {
    const value = runInContext(
      `globalThis.probe = ${code}`,
      env.getVmContext()!,
    );
    expect(Object.keys(value)).toHaveLength(1);

    await env.teardown();

    expect(Object.keys(value)).toHaveLength(0);
  });

  it('keeps the properties of an object created outside the sandbox', async () => {
    const value = {foo: 1};
    Reflect.set(env.global, 'probe', value);

    await env.teardown();

    expect(value).toEqual({foo: 1});
  });

  it('keeps the built-ins that fake timers replaced', async () => {
    const {Date: RealDate, Intl: RealIntl} = env.global;
    env.fakeTimersModern!.useFakeTimers();
    expect(env.global.Date).not.toBe(RealDate);

    // Restores the real ones
    await env.teardown();

    expect(typeof RealDate.now).toBe('function');
    expect(typeof RealIntl.DateTimeFormat).toBe('function');
  });

  it.each(['globalThis', 'process', 'Object'])(
    'keeps the properties of `%s` when a test sets it as another global',
    async name => {
      const value = Reflect.get(env.global, name);
      const keys = Reflect.ownKeys(value);
      Reflect.set(env.global, 'probe', value);

      await env.teardown();

      expect(Reflect.ownKeys(value)).toEqual(expect.arrayContaining(keys));
    },
  );

  it('keeps the built-ins when a test sets a proxy of the global object', async () => {
    const {global} = env;
    const keys = Reflect.ownKeys(global);
    Reflect.set(global, 'probe', new Proxy(global, {}));

    await env.teardown();

    expect(Reflect.ownKeys(global)).toEqual(expect.arrayContaining(keys));
  });

  it('does not run getters that a test defined', async () => {
    const getter = jest.fn();
    Object.defineProperty(env.global, 'probe', {get: getter});

    await env.teardown();

    expect(getter).not.toHaveBeenCalled();
  });

  it('can be torn down twice', async () => {
    const {proxy, revoke} = Proxy.revocable({}, {});
    Reflect.set(env.global, 'probe', proxy);
    await env.teardown();
    revoke();

    await expect(env.teardown()).resolves.toBeUndefined();
  });
});

describe('global object', () => {
  // Node intercepts all access to the global object of a contextified object,
  // which is slow and differs from a real global object in these cases.
  it.each([
    [
      'assigning to an undeclared variable in strict mode throws',
      `(() => {
        'use strict';
        try {
          undeclared = 1;
        } catch (error) {
          return error.message;
        }
      })()`,
      'undeclared is not defined',
    ],
    [
      'a getter runs on the global object',
      `Object.defineProperty(globalThis, 'probe', {
        get() { return this === globalThis; },
      });
      probe`,
      true,
    ],
  ])('%s', (_, code, expected) => {
    const env = new NodeEnvironment(
      {globalConfig: makeGlobalConfig(), projectConfig: makeProjectConfig()},
      context,
    );

    expect(runInContext(code, env.getVmContext()!)).toBe(expected);
  });
});

describe('lazy globals', () => {
  const property = 'lazyGlobalProbe';
  let resolutions: number;

  // Node 26 exposes the builtin modules as lazy globals, which must not be
  // resolved just because an environment was constructed.
  const loadEnvironmentWithLazyGlobal = (value?: Record<string, unknown>) => {
    resolutions = 0;
    Object.defineProperty(globalThis, property, {
      configurable: true,
      enumerable: false,
      get() {
        resolutions++;
        return value ?? {module: property};
      },
    });

    let Environment: typeof NodeEnvironment;
    jest.isolateModules(() => {
      Environment = require('../').default;
    });
    return Environment!;
  };

  afterEach(() => {
    // @ts-expect-error: probe property
    delete globalThis[property];
  });

  it('does not resolve a lazy global when constructing an environment', () => {
    const Environment = loadEnvironmentWithLazyGlobal();

    const env = new Environment(
      {globalConfig: makeGlobalConfig(), projectConfig: makeProjectConfig()},
      context,
    );

    expect(env.global).toBeDefined();
    expect(resolutions).toBe(0);
    expect(
      Object.getOwnPropertyDescriptor(globalThis, property),
    ).toHaveProperty('get');
  });

  it('resolves a lazy global once it is read in the sandbox', () => {
    const Environment = loadEnvironmentWithLazyGlobal();

    const env = new Environment(
      {globalConfig: makeGlobalConfig(), projectConfig: makeProjectConfig()},
      context,
    );

    // @ts-expect-error: probe property
    expect(env.global[property]).toEqual({module: property});
    expect(resolutions).toBe(1);
  });

  it('keeps the properties of a lazy global if another environment has no cleanup', async () => {
    const value = Object.assign(Object.create(null), {module: property});
    const Environment = loadEnvironmentWithLazyGlobal(value);
    const [env, otherEnv] = ['on', 'off'].map(
      globalsCleanup =>
        new Environment(
          {
            globalConfig: makeGlobalConfig(),
            projectConfig: makeProjectConfig({
              testEnvironmentOptions: {globalsCleanup},
            }),
          },
          context,
        ),
    );

    expect(runInContext(property, env.getVmContext()!)).toBe(value);
    await env.teardown();
    await otherEnv.teardown();

    expect(Object.keys(value)).toEqual(['module']);
  });
});

describe('native Temporal', () => {
  const testWithNativeTemporal =
    'Temporal' in globalThis && 'toTemporalInstant' in Date.prototype
      ? test
      : test.skip;

  testWithNativeTemporal(
    'Date.prototype.toTemporalInstant returns the sandbox Temporal.Instant',
    async () => {
      // Given a Node environment with native Temporal available
      const env = new NodeEnvironment(
        {globalConfig: makeGlobalConfig(), projectConfig: makeProjectConfig()},
        context,
      );

      try {
        // When a native Date is converted to an Instant inside the sandbox
        const isSandboxInstant = runInContext(
          'new Date().toTemporalInstant() instanceof Temporal.Instant',
          env.getVmContext()!,
        );

        // Then the result uses the Temporal constructor visible in that sandbox
        expect(isSandboxInstant).toBe(true);
      } finally {
        await env.teardown();
      }
    },
  );

  testWithNativeTemporal(
    'keeps Temporal.Instant constructors isolated between environments',
    async () => {
      // Given two Node environments with native Temporal available
      const config = {
        globalConfig: makeGlobalConfig(),
        projectConfig: makeProjectConfig(),
      };
      const firstEnvironment = new NodeEnvironment(config, context);
      // And a separate sandbox for another test file
      const secondEnvironment = new NodeEnvironment(config, context);

      try {
        // When each sandbox exposes its native Instant constructor
        const firstInstant = runInContext(
          'Temporal.Instant',
          firstEnvironment.getVmContext()!,
        );
        const secondInstant = runInContext(
          'Temporal.Instant',
          secondEnvironment.getVmContext()!,
        );

        // Then test files do not share the same mutable constructor
        expect(firstInstant).not.toBe(secondInstant);
      } finally {
        await firstEnvironment.teardown();
        await secondEnvironment.teardown();
      }
    },
  );
});
