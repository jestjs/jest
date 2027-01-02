/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {expect as jestExpect} from '../';

const modifiers = ['not', 'rejects', 'resolves'] as const;

test('lists the modifiers and every matcher', () => {
  const expectation = jestExpect(1);
  const [first, second, third, ...names] = Object.keys(expectation);

  expect([first, second, third]).toEqual(modifiers);
  expect(names).toContain('toBe');
  expect(Object.keys(expectation.not)).toEqual(names);
  for (const modifier of ['rejects', 'resolves'] as const) {
    expect(Object.keys(expectation[modifier])).toEqual(['not', ...names]);
    expect(Object.keys(expectation[modifier].not)).toEqual(names);
  }
});

test.each(modifiers)('creates the matchers of `.%s` once', modifier => {
  const expectation = jestExpect(1);

  expect(expectation[modifier]).toBe(expectation[modifier]);
  expect(expectation[modifier]).not.toBe(jestExpect(1)[modifier]);
});

test.each(modifiers)('`.%s` is an ordinary property', modifier => {
  const expectation = jestExpect(1);

  expect(Object.getOwnPropertyDescriptor(expectation, modifier)).toEqual({
    configurable: true,
    enumerable: true,
    value: expectation[modifier],
    writable: true,
  });
  expect(Object.getOwnPropertySymbols(expectation)).toEqual([]);
});

// The matchers of a modifier are created when something first uses it.
describe.each(modifiers)('first use of `.%s`', modifier => {
  const names = Object.keys(jestExpect(1)[modifier]);

  test.each<[string, (matchers: any) => unknown, unknown]>([
    ['read', matchers => typeof matchers.toBe, 'function'],
    ['list', matchers => Object.keys(matchers), names],
    ['look for', matchers => 'toBe' in matchers, true],
    [
      'describe',
      matchers => Object.getOwnPropertyDescriptor(matchers, 'toBe'),
      {
        configurable: true,
        enumerable: true,
        value: expect.any(Function),
        writable: true,
      },
    ],
    ['copy', matchers => Object.keys({...matchers}), names],
  ])('can %s matchers', (_, use, expected) => {
    expect(use(jestExpect(1)[modifier])).toEqual(expected);
  });

  test.each<[string, (matchers: any) => void, unknown]>([
    ['set', matchers => (matchers.toBe = 1), 1],
    [
      'define',
      matchers => Object.defineProperty(matchers, 'toBe', {value: 1}),
      1,
    ],
    ['delete', matchers => delete matchers.toBe, undefined],
    ['freeze', Object.freeze, expect.any(Function)],
    [
      'change the prototype of',
      matchers =>
        Object.setPrototypeOf(matchers, Object.freeze({toBe: 'inherited'})),
      expect.any(Function),
    ],
  ])('can %s matchers', (_, change, expected) => {
    const matchers: any = jestExpect(1)[modifier];
    change(matchers);

    expect(matchers.toBe).toEqual(expected);
    expect(matchers.toEqual).toEqual(expect.any(Function));
  });
});

describe.each(modifiers)('replacing `.%s`', modifier => {
  test.each([{}, undefined])('sets it to %p', replacement => {
    const expectation: any = jestExpect(1);
    expectation[modifier] = replacement;

    expect(expectation[modifier]).toBe(replacement);
    expect(Object.keys(expectation)).toEqual(Object.keys(jestExpect(1)));
    expect(jestExpect(1)[modifier]).toBeDefined();
  });

  test('on an object that inherits from an expectation only changes that object', () => {
    const expectation: any = jestExpect(1);
    const child = Object.create(expectation);
    child[modifier] = 'replacement';

    expect(child[modifier]).toBe('replacement');
    expect(expectation[modifier]).not.toBe('replacement');
  });

  test('works on a sealed expectation', () => {
    const expectation: any = Object.seal(jestExpect(1));
    expectation[modifier] = 'replacement';

    expect(expectation[modifier]).toBe('replacement');
  });

  test('works while a test mocks `Object.defineProperty`', () => {
    const expectation: any = jestExpect(1);
    const spy = jest.spyOn(Object, 'defineProperty').mockReturnValue({});
    try {
      expectation[modifier] = 'replacement';
    } finally {
      spy.mockRestore();
    }

    expect(expectation[modifier]).toBe('replacement');
  });

  test('on a frozen expectation throws', () => {
    const expectation: any = Object.freeze(jestExpect(1));

    expect(() => {
      expectation[modifier] = {};
    }).toThrow(TypeError);
  });
});

test('an expectation keeps its matchers when `expect.extend` replaces them', async () => {
  const extend = (pass: boolean) =>
    jestExpect.extend({toPass: () => ({message: () => `${pass}`, pass})});
  extend(true);
  const expectation: any = jestExpect(1);
  const resolved: any = jestExpect(Promise.resolve(1));
  const rejected: any = jestExpect(() => Promise.reject(1));
  extend(false);

  expectation.toPass();
  expect(() => expectation.not.toPass()).toThrow('true');
  await expect(resolved.resolves.not.toPass()).rejects.toThrow('true');
  await expect(rejected.rejects.not.toPass()).rejects.toThrow('true');
  expect(() => (jestExpect(1) as any).toPass()).toThrow('false');
});

// Only lets known names through, and also wraps the modifiers.
const wrapDeep = (matchers: any): any =>
  new Proxy(matchers, {
    get(target, key, receiver) {
      if (!Object.keys(target).includes(key as string)) {
        throw new Error(`Unknown matcher: ${String(key)}`);
      }
      const value = Reflect.get(target, key, receiver);
      return typeof value === 'object' ? wrapDeep(value) : value;
    },
  });

test.each([
  ['a copy', (expectation: any) => ({...expectation})],
  ['an object that inherits from it', Object.create],
  ['a frozen expectation', Object.freeze],
  [
    'a copy of its string-named properties',
    (expectation: any) => {
      const copy = {};
      for (const name of Object.getOwnPropertyNames(expectation)) {
        Object.defineProperty(
          copy,
          name,
          Object.getOwnPropertyDescriptor(expectation, name)!,
        );
      }
      return copy;
    },
  ],
  ['a proxy', (expectation: any) => new Proxy(expectation, {})],
  ['a proxy that wraps what it returns', wrapDeep],
])('modifiers work on %s', async (_, wrap) => {
  wrap(jestExpect(1)).not.toBe(2);
  expect(() => wrap(jestExpect(1)).not.toBe(1)).toThrow('not');
  await wrap(jestExpect(Promise.resolve(1))).resolves.toBe(1);
  await wrap(jestExpect(Promise.reject(1))).rejects.not.toBe(2);
});

test.each(['resolves', 'rejects'] as const)(
  '`.%s` keeps its own `.not` while `Object.prototype` has an accessor for it',
  modifier => {
    const shared = {};
    Object.defineProperty(Object.prototype, 'not', {
      configurable: true,
      get: () => shared,
      set() {},
    });
    let nots: Array<unknown>;
    try {
      nots = [1, 2].map(value => (jestExpect(value)[modifier] as any).not);
    } finally {
      delete (Object.prototype as any).not;
    }

    expect(shared).toEqual({});
    expect(nots[0]).not.toBe(nots[1]);
    expect(nots[0]).toHaveProperty('toBe');
  },
);

test.each([...modifiers, 'get', 'set', 'value', 'writable'])(
  'modifiers work while `Object.prototype` has `%s`',
  name => {
    const prototype: any = Object.prototype;
    prototype[name] = 'inherited';
    let kinds: Array<string>;
    try {
      const expectation = jestExpect(1);
      kinds = modifiers.map(modifier => typeof expectation[modifier].toBe);
    } finally {
      delete prototype[name];
    }

    expect(kinds).toEqual(['function', 'function', 'function']);
  },
);

test.each([
  'get',
  'getPrototypeOf',
  'has',
  'isExtensible',
  'set',
  'setPrototypeOf',
])(
  'matchers of modifiers can be used and set while `Object.prototype` has a `%s` method',
  name => {
    const prototype: any = Object.prototype;
    const method = jest.fn();
    prototype[name] = method;
    let results: Array<unknown>;
    try {
      const matchers: any = jestExpect(1).not;
      matchers.toBe = 'replacement';
      results = [
        matchers.toBe,
        Object.getPrototypeOf(matchers) === prototype,
        Object.isExtensible(matchers),
        Reflect.setPrototypeOf(matchers, prototype),
      ];
    } finally {
      delete prototype[name];
    }

    expect(results).toEqual(['replacement', true, true, true]);
    expect(method).not.toHaveBeenCalled();
  },
);

describe('without the global `Proxy`', () => {
  const OriginalProxy = globalThis.Proxy;

  afterEach(() => {
    globalThis.Proxy = OriginalProxy;
  });

  const useModifiers = async (expectFunction: any) => {
    expectFunction(1).toBe(1);
    expectFunction(1).not.toBe(2);
    await expectFunction(Promise.resolve(1)).resolves.toBe(1);
    await expectFunction(Promise.reject(1)).rejects.not.toBe(2);
    expect(() => expectFunction(1).not.toBe(1)).toThrow('toBe');
  };

  test('modifiers work if a test removes it', async () => {
    (globalThis as any).Proxy = undefined;

    await useModifiers(jestExpect);
  });

  test('modifiers work if a test mocks it', async () => {
    const mock = jest.fn(() => ({}));
    globalThis.Proxy = mock as any;

    await useModifiers(jestExpect);
    expect(mock).not.toHaveBeenCalled();
  });

  test.each<[string, unknown]>([
    ['removed', undefined],
    ['replaced with a mock', jest.fn(() => ({}))],
    ['replaced with an empty mock', jest.fn()],
    ['replaced with an arrow function', () => ({})],
    [
      'replaced with a polyfill without traps',
      class {
        constructor(target: object) {
          return {...target};
        }
      },
    ],
  ])('modifiers work if it is %s before `expect` loads', async (_, proxy) => {
    (globalThis as any).Proxy = proxy;
    let isolatedExpect: any;
    jest.isolateModules(() => {
      isolatedExpect = require('../').expect;
    });

    await useModifiers(isolatedExpect);
  });

  test('modifiers work if a setup file spied on it and a test restored it', async () => {
    const spy = jest.spyOn(globalThis, 'Proxy');
    let isolatedExpect: any;
    jest.isolateModules(() => {
      isolatedExpect = require('../').expect;
    });
    spy.mockRestore();

    await useModifiers(isolatedExpect);
  });
});

test('modifiers work while a test mocks `Object.defineProperty`', async () => {
  const spy = jest.spyOn(Object, 'defineProperty').mockReturnValue({});
  try {
    jestExpect(1).toBe(1);
    jestExpect(1).not.toBe(2);
    await jestExpect(Promise.resolve(1)).resolves.toBe(1);
    await jestExpect(Promise.reject(1)).rejects.toBe(1);
    jestExpect(spy.mock.calls).toEqual([]);
  } finally {
    spy.mockRestore();
  }
});

test('modifiers work after a setup file mocked `Object.defineProperty` and a test restored it', async () => {
  const spy = jest.spyOn(Object, 'defineProperty');
  let setupExpect!: typeof jestExpect;
  jest.isolateModules(() => {
    setupExpect = require('../').expect;
  });
  spy.mockRestore();

  setupExpect(1).not.toBe(2);
  expect(() => setupExpect(1).not.toBe(1)).toThrow('not');
  await setupExpect(Promise.resolve(1)).resolves.toBe(1);
});

test.each([
  ['resolves', () => Promise.reject(1)],
  ['rejects', () => Promise.resolve(1)],
] as const)(
  '`.%s` reports where `expect()` was called',
  async (modifier, createPromise) => {
    const callExpect = () => jestExpect(createPromise());
    const expectation = callExpect();

    await expect(expectation[modifier].toBe(1)).rejects.toMatchObject({
      stack: expect.stringContaining('callExpect'),
    });
  },
);

test.each(['forEach', 'map', 'push'] as const)(
  '`expect()` does not call `Array.prototype.%s`, which a test can spy on',
  name => {
    const spy = jest.spyOn(Array.prototype, name);
    let numCalls: number;
    try {
      jestExpect(1).toBe(1);
      numCalls = spy.mock.calls.length;
    } finally {
      spy.mockRestore();
    }

    expect(numCalls).toBe(0);
  },
);
