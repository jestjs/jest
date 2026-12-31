/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/// <reference lib="ESNext.Disposable" preserve="true" />

/* eslint-disable local/prefer-rest-params-eventually */

import {
  type FunctionParameters,
  type FunctionSignatures,
  equals,
  iterableEquality,
} from '@jest/expect-utils';
import {isPromise} from 'jest-util';

export type MockMetadataType =
  | 'object'
  | 'array'
  | 'regexp'
  | 'function'
  | 'constant'
  | 'collection'
  | 'null'
  | 'undefined';

export type MockMetadata<T, MetadataType = MockMetadataType> = {
  ref?: number;
  members?: Record<string, MockMetadata<T>>;
  mockImpl?: T;
  name?: string;
  refID?: number;
  type?: MetadataType;
  value?: T;
  length?: number;
};

export type ClassLike = new (...args: any) => any;
export type FunctionLike = (...args: any) => any;

export type ConstructorLikeKeys<T> = keyof {
  [K in keyof T as Required<T>[K] extends ClassLike ? K : never]: T[K];
};

export type MethodLikeKeys<T> = keyof {
  [K in keyof T as Required<T>[K] extends FunctionLike ? K : never]: T[K];
};

export type PropertyLikeKeys<T> = Exclude<
  keyof T,
  ConstructorLikeKeys<T> | MethodLikeKeys<T>
>;

export type MockedClass<T extends ClassLike> = MockInstance<
  (...args: ConstructorParameters<T>) => Mocked<InstanceType<T>>
> &
  (new (...args: ConstructorParameters<T>) => Mocked<InstanceType<T>>) &
  MockedObject<T>;

export type MockedFunction<T extends FunctionLike> = MockInstance<T> &
  MockedObject<T>;

type MockedFunctionShallow<T extends FunctionLike> = MockInstance<T> & T;

export type MockedObject<T extends object> = {
  [K in keyof T]: T[K] extends ClassLike
    ? MockedClass<T[K]>
    : T[K] extends FunctionLike
      ? MockedFunction<T[K]>
      : T[K] extends object
        ? MockedObject<T[K]>
        : T[K];
} & T;

type MockedObjectShallow<T extends object> = {
  [K in keyof T]: T[K] extends ClassLike
    ? MockedClass<T[K]>
    : T[K] extends FunctionLike
      ? MockedFunctionShallow<T[K]>
      : T[K];
} & T;

export type Mocked<T> = T extends ClassLike
  ? MockedClass<T>
  : T extends FunctionLike
    ? MockedFunction<T>
    : T extends object
      ? MockedObject<T>
      : T;

export type MockedShallow<T> = T extends ClassLike
  ? MockedClass<T>
  : T extends FunctionLike
    ? MockedFunctionShallow<T>
    : T extends object
      ? MockedObjectShallow<T>
      : T;

export type UnknownFunction = (...args: Array<unknown>) => unknown;
export type UnknownClass = new (...args: Array<unknown>) => unknown;

export type SpiedClass<T extends ClassLike = UnknownClass> = MockInstance<
  (...args: ConstructorParameters<T>) => InstanceType<T>
>;

export type SpiedFunction<T extends FunctionLike = UnknownFunction> =
  MockInstance<(...args: Parameters<T>) => ReturnType<T>, T>;

export type SpiedGetter<T> = MockInstance<() => T>;

export type SpiedSetter<T> = MockInstance<(arg: T) => void>;

export type Spied<T extends ClassLike | FunctionLike> = T extends ClassLike
  ? SpiedClass<T>
  : T extends FunctionLike
    ? SpiedFunction<T>
    : never;

/**
 * All what the internal typings need is to be sure that we have any-function.
 * `FunctionLike` type ensures that and helps to constrain the type as well.
 * The default of `UnknownFunction` makes sure that `any`s do not leak to the
 * user side. For instance, calling `fn()` without implementation will return
 * a mock of `(...args: Array<unknown>) => unknown` type. If implementation
 * is provided, its typings are inferred correctly.
 */
export interface Mock<T extends FunctionLike = UnknownFunction>
  extends Function, MockInstance<T> {
  new (...args: Parameters<T>): ReturnType<T>;
  (...args: Parameters<T>): ReturnType<T>;
}

/**
 * Like the built-in `ReturnType<T>`, but for overloaded functions yields a
 * union of up to 15 overloads' return types instead of only the last one.
 */
type OverloadedReturnType<T extends FunctionLike> =
  FunctionSignatures<T> extends infer S
    ? S extends FunctionLike
      ? ReturnType<S>
      : never
    : never;

type ResolveType<T extends FunctionLike> = [
  Extract<OverloadedReturnType<T>, PromiseLike<any>>,
] extends [never]
  ? never
  : Extract<OverloadedReturnType<T>, PromiseLike<any>> extends PromiseLike<
        infer U
      >
    ? U
    : never;

type LastResolveType<T extends FunctionLike> = ResolveType<
  (...args: Parameters<T>) => ReturnType<T>
>;

type RejectType<T extends FunctionLike> = [
  Extract<OverloadedReturnType<T>, PromiseLike<any>>,
] extends [never]
  ? never
  : unknown;

export interface MockInstance<
  T extends FunctionLike = UnknownFunction,
  Overloads extends FunctionLike = T,
> extends Disposable {
  _isMockFunction: true;
  _protoImpl: Function;
  getMockImplementation(): T | undefined;
  getMockName(): string;
  mock: MockFunctionState<T>;
  mockClear(): this;
  mockReset(): this;
  mockRestore(): void;
  mockImplementation(fn: T): this;
  mockImplementationOnce(fn: T): this;
  withImplementation(fn: T, callback: () => Promise<unknown>): Promise<void>;
  withImplementation(fn: T, callback: () => void): void;
  mockName(name: string): this;
  mockReturnThis(): this;
  // The signature for the last overload of `T` comes first in each pair:
  // TypeScript takes the types of callback parameters from it. `NoInfer` keeps
  // the other overloads out of a return type inferred from the mock.
  /* eslint-disable @typescript-eslint/unified-signatures */
  mockReturnValue(value: ReturnType<T>): this;
  mockReturnValue(value: NoInfer<OverloadedReturnType<Overloads>>): this;
  mockReturnValueOnce(value: ReturnType<T>): this;
  mockReturnValueOnce(value: NoInfer<OverloadedReturnType<Overloads>>): this;
  mockResolvedValue(value: LastResolveType<T>): this;
  mockResolvedValue(value: NoInfer<ResolveType<Overloads>>): this;
  mockResolvedValueOnce(value: LastResolveType<T>): this;
  mockResolvedValueOnce(value: NoInfer<ResolveType<Overloads>>): this;
  /* eslint-enable @typescript-eslint/unified-signatures */
  mockRejectedValue(value: RejectType<Overloads>): this;
  mockRejectedValueOnce(value: RejectType<Overloads>): this;
  whenCalledWith(...args: FunctionParameters<T>): Mock<T>;
}

export interface Replaced<T = unknown> {
  /**
   * Restore property to its original value known at the time of mocking.
   */
  restore(): void;
  /**
   * Change the value of the property.
   */
  replaceValue(value: T): this;
}

type AccessorSpyState = {
  descriptor: PropertyDescriptor;
  isPropertyOwner: boolean;
  object: object;
  property: string | symbol;
};

type SpyRestorer = {
  (): void;
  object?: object;
  property?: string | symbol;
};

type ReplacedPropertyRestorer<T extends object, K extends keyof T> = {
  (): void;
  object: T;
  property: string | symbol;
  replaced: Replaced<T[K]>;
};

type MockFunctionResultIncomplete = {
  type: 'incomplete';
  /**
   * Result of a single call to a mock function that has not yet completed.
   * This occurs if you test the result from within the mock function itself,
   * or from within a function that was called by the mock.
   */
  value: undefined;
};
type MockFunctionResultReturn<T extends FunctionLike = UnknownFunction> = {
  type: 'return';
  /**
   * Result of a single call to a mock function that returned.
   */
  value: ReturnType<T>;
};
type MockFunctionResultThrow = {
  type: 'throw';
  /**
   * Result of a single call to a mock function that threw.
   */
  value: unknown;
};

type MockFunctionResult<T extends FunctionLike = UnknownFunction> =
  | MockFunctionResultIncomplete
  | MockFunctionResultReturn<T>
  | MockFunctionResultThrow;

type MockFunctionState<T extends FunctionLike = UnknownFunction> = {
  /**
   * List of the call arguments of all calls that have been made to the mock.
   */
  calls: Array<Parameters<T>>;
  /**
   * List of all the object instances that have been instantiated from the mock.
   */
  instances: Array<ReturnType<T>>;
  /**
   * List of all the function contexts that have been applied to calls to the mock.
   */
  contexts: Array<ThisParameterType<T>>;
  /**
   * List of the call order indexes of the mock. Jest is indexing the order of
   * invocations of all mocks in a test file. The index is starting with `1`.
   */
  invocationCallOrder: Array<number>;
  /**
   * List of the call arguments of the last call that was made to the mock.
   * If the function was not called, it will return `undefined`.
   */
  lastCall?: Parameters<T>;
  /**
   * List of the results of all calls that have been made to the mock.
   */
  results: Array<MockFunctionResult<T>>;
};

type WhenCalledWithRegistration = {
  matchers: ReadonlyArray<unknown>;
  subMock: Mock;
};

type MockImplementation = {
  fallbackImpl: Function | undefined;
  mockImpl: Function | undefined;
  specificMockImpls: Array<Function>;
};

type MockFunctionConfig = MockImplementation & {
  implementationStack?: Array<MockImplementation>;
  mockName: string;
  whenCalledWithRegistrations: Array<WhenCalledWithRegistration>;
};

const MOCK_CONSTRUCTOR_NAME = 'mockConstructor';

// Bound once, so a spy on WeakMap's get or set, or on call, doesn't call
// itself to look up or create its state.
const getWeakMapEntry = Function.prototype.call.bind(WeakMap.prototype.get) as <
  K extends WeakKey,
  V,
>(
  map: WeakMap<K, V>,
  key: K,
) => V | undefined;

const setWeakMapEntry = Function.prototype.call.bind(WeakMap.prototype.set) as <
  K extends WeakKey,
  V,
>(
  map: WeakMap<K, V>,
  key: K,
  value: V,
) => void;

const FUNCTION_NAME_RESERVED_PATTERN =
  /[\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
const FUNCTION_NAME_RESERVED_REPLACE = new RegExp(
  FUNCTION_NAME_RESERVED_PATTERN.source,
  'g',
);

const RESERVED_KEYWORDS = new Set([
  'arguments',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'eval',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

function matchArity(fn: Function, length: number): Function {
  let mockConstructor;

  switch (length) {
    case 1:
      mockConstructor = function (this: unknown, _a: unknown) {
        return fn.apply(this, arguments);
      };
      break;
    case 2:
      mockConstructor = function (this: unknown, _a: unknown, _b: unknown) {
        return fn.apply(this, arguments);
      };
      break;
    case 3:
      mockConstructor = function (
        this: unknown,
        _a: unknown,
        _b: unknown,
        _c: unknown,
      ) {
        return fn.apply(this, arguments);
      };
      break;
    case 4:
      mockConstructor = function (
        this: unknown,
        _a: unknown,
        _b: unknown,
        _c: unknown,
        _d: unknown,
      ) {
        return fn.apply(this, arguments);
      };
      break;
    case 5:
      mockConstructor = function (
        this: unknown,
        _a: unknown,
        _b: unknown,
        _c: unknown,
        _d: unknown,
        _e: unknown,
      ) {
        return fn.apply(this, arguments);
      };
      break;
    case 6:
      mockConstructor = function (
        this: unknown,
        _a: unknown,
        _b: unknown,
        _c: unknown,
        _d: unknown,
        _e: unknown,
        _f: unknown,
      ) {
        return fn.apply(this, arguments);
      };
      break;
    case 7:
      mockConstructor = function (
        this: unknown,
        _a: unknown,
        _b: unknown,
        _c: unknown,
        _d: unknown,
        _e: unknown,
        _f: unknown,
        _g: unknown,
      ) {
        return fn.apply(this, arguments);
      };
      break;
    case 8:
      mockConstructor = function (
        this: unknown,
        _a: unknown,
        _b: unknown,
        _c: unknown,
        _d: unknown,
        _e: unknown,
        _f: unknown,
        _g: unknown,
        _h: unknown,
      ) {
        return fn.apply(this, arguments);
      };
      break;
    case 9:
      mockConstructor = function (
        this: unknown,
        _a: unknown,
        _b: unknown,
        _c: unknown,
        _d: unknown,
        _e: unknown,
        _f: unknown,
        _g: unknown,
        _h: unknown,
        _i: unknown,
      ) {
        return fn.apply(this, arguments);
      };
      break;
    default:
      mockConstructor = function (this: unknown) {
        return fn.apply(this, arguments);
      };
      break;
  }

  return mockConstructor;
}

function getObjectType(value: unknown): string {
  return Object.prototype.toString.apply(value).slice(8, -1);
}

function getType(ref?: unknown): MockMetadataType | null {
  const typeName = getObjectType(ref);
  if (
    [
      'Function',
      'AsyncFunction',
      'GeneratorFunction',
      'AsyncGeneratorFunction',
    ].includes(typeName)
  ) {
    return 'function';
  }
  if (Array.isArray(ref)) {
    return 'array';
  }
  if (typeName === 'Object' || typeName === 'Module') {
    return 'object';
  }
  if (['Number', 'String', 'Boolean', 'Symbol', 'BigInt'].includes(typeName)) {
    return 'constant';
  }
  if (['Map', 'WeakMap', 'Set'].includes(typeName)) {
    return 'collection';
  }
  if (typeName === 'RegExp') {
    return 'regexp';
  }
  if (ref === undefined) {
    return 'undefined';
  }
  if (ref === null) {
    return 'null';
  }
  return null;
}

function isReadonlyProp(object: unknown, prop: string): boolean {
  if (['arguments', 'caller', 'callee', 'name', 'length'].includes(prop)) {
    const typeName = getObjectType(object);
    return [
      'Function',
      'AsyncFunction',
      'GeneratorFunction',
      'AsyncGeneratorFunction',
    ].includes(typeName);
  }

  if (['source', 'global', 'ignoreCase', 'multiline'].includes(prop)) {
    return getObjectType(object) === 'RegExp';
  }

  return false;
}

// Sinon empties the `methods` of a clock when it removes the fake timers.
const isRemovedFakeTimer = (original: any): boolean =>
  original.clock?.methods?.length === 0;

const normalizePropertyKey = (key: PropertyKey) =>
  typeof key === 'number' ? String(key) : key;

export class ModuleMocker {
  private readonly _environmentGlobal: typeof globalThis;
  private _mockState: WeakMap<Mock, MockFunctionState>;
  private _mockConfigRegistry: WeakMap<Function, MockFunctionConfig>;
  private readonly _accessorSpies = new WeakMap<
    FunctionLike,
    AccessorSpyState
  >();
  private _spyState: Set<SpyRestorer>;
  private _invocationCallCounter: number;
  // A snapshot is materialized lazily after resetAllMocks replaces the live
  // registry. Nothing needs to enumerate the weak keys.
  private readonly _manualMockDefaults = new WeakMap<
    Mock,
    Pick<
      MockFunctionConfig,
      'fallbackImpl' | 'mockImpl' | 'whenCalledWithRegistrations'
    >
  >();
  private _manualMockCreationScope: Set<Mock> | undefined;

  /**
   * @see README.md
   * @param global Global object of the test environment, used to create
   * mocks
   */
  constructor(global: typeof globalThis) {
    this._environmentGlobal = global;
    this._mockState = new WeakMap();
    this._mockConfigRegistry = new WeakMap();
    this._spyState = new Set();
    this._invocationCallCounter = 1;
  }

  private _getSlots(object?: Record<string, any>): Array<string> {
    if (!object) {
      return [];
    }

    const slots = new Set<string>();
    const EnvObjectProto = this._environmentGlobal.Object.prototype;
    const EnvFunctionProto = this._environmentGlobal.Function.prototype;
    const EnvRegExpProto = this._environmentGlobal.RegExp.prototype;

    // Also check the builtins in the current context as they leak through
    // core node modules.
    const ObjectProto = Object.prototype;
    const FunctionProto = Function.prototype;
    const RegExpProto = RegExp.prototype;

    // Properties of Object.prototype, Function.prototype and RegExp.prototype
    // are never reported as slots
    while (
      object != null &&
      object !== EnvObjectProto &&
      object !== EnvFunctionProto &&
      object !== EnvRegExpProto &&
      object !== ObjectProto &&
      object !== FunctionProto &&
      object !== RegExpProto
    ) {
      const ownNames = Object.getOwnPropertyNames(object);

      for (const prop of ownNames) {
        if (isReadonlyProp(object, prop)) {
          continue;
        }

        const propDesc = Object.getOwnPropertyDescriptor(object, prop);
        if ((propDesc !== undefined && !propDesc.get) || object.__esModule) {
          slots.add(prop);
        }
      }

      object = Object.getPrototypeOf(object);
    }

    return [...slots];
  }

  // Without this, sub-mock references the user kept via `whenCalledWith(...)`
  // would silently retain their prior impl and queued onces after the parent
  // is reset.
  private _resetWhenCalledWithSubMocks(f: Mock): void {
    const config =
      getWeakMapEntry(this._mockConfigRegistry, f) ??
      getWeakMapEntry(this._manualMockDefaults, f);
    if (!config) return;
    for (const branch of config.whenCalledWithRegistrations) {
      branch.subMock.mockReset();
    }
  }

  private _makeWhenDispatcherImpl<T extends FunctionLike>(
    f: Mock<T>,
  ): Function {
    const ensureConfig = (mock: Mock) => this._ensureMockConfig(mock);
    // Precedence rules, in order of priority:
    //   1. The earliest matching branch with a queued `*Once` impl drains
    //      first. This is what gives users the intuitive "exhaust all queued
    //      onces before falling back" behavior even when the queued once was
    //      registered against a different (but overlapping) matcher.
    //   2. Among matching branches with no queued onces, the most-recently
    //      registered persistent impl wins.
    //   3. If no matching branch has any active impl, fall through to
    //      `fallbackImpl` — whatever mockImpl was present when this
    //      dispatcher took over (e.g. spyOn's original-method bridge).
    // Targets are always invoked via `.apply` (never `Reflect.construct`),
    // mirroring `mockConstructor`'s own handling of `new` and keeping the
    // behavior consistent for non-constructable targets (arrow fn fallbacks,
    // method-shorthand spies, etc.).
    return function whenCalledWithDispatcherImpl(
      this: unknown,
      ...callArgs: Parameters<T>
    ) {
      const config = ensureConfig(f);
      const matching = config.whenCalledWithRegistrations.filter(branch =>
        equals(branch.matchers, callArgs, [iterableEquality]),
      );
      // (1) Forward find: first matching branch with a queued once.
      const onceBranch = matching.find(
        branch => ensureConfig(branch.subMock).specificMockImpls.length > 0,
      );
      if (onceBranch) {
        return onceBranch.subMock.apply(this, callArgs);
      }
      // (2) Reverse walk for last-registered persistent.
      for (let i = matching.length - 1; i >= 0; i--) {
        const branch = matching[i];
        if (ensureConfig(branch.subMock).mockImpl !== undefined) {
          return branch.subMock.apply(this, callArgs);
        }
      }
      // (3) Fall through to the pre-dispatcher impl.
      if (config.fallbackImpl !== undefined) {
        return config.fallbackImpl.apply(this, callArgs);
      }
      // (4) Fall through to the prototype impl (class hierarchy auto-mocks).
      if (f._protoImpl) {
        return f._protoImpl.apply(this, callArgs);
      }
      return undefined;
    };
  }

  private _ensureMockConfig(f: Mock): MockFunctionConfig {
    let config = getWeakMapEntry(this._mockConfigRegistry, f);
    if (!config) {
      config = this._defaultMockConfig();
      const initial = getWeakMapEntry(this._manualMockDefaults, f);
      if (initial) {
        config.fallbackImpl = initial.fallbackImpl;
        config.mockImpl = initial.mockImpl;
        config.whenCalledWithRegistrations = [
          ...initial.whenCalledWithRegistrations,
        ];
      }
      setWeakMapEntry(this._mockConfigRegistry, f, config);
    }
    return config;
  }

  private _ensureMockState<T extends UnknownFunction>(
    f: Mock<T>,
  ): MockFunctionState<T> {
    let state = getWeakMapEntry(this._mockState, f);
    if (!state) {
      state = this._defaultMockState();
      setWeakMapEntry(this._mockState, f, state);
    }
    if (state.calls.length > 0) {
      state.lastCall = state.calls.at(-1);
    }
    return state;
  }

  private _defaultMockConfig(): MockFunctionConfig {
    return {
      fallbackImpl: undefined,
      mockImpl: undefined,
      mockName: 'jest.fn()',
      specificMockImpls: [],
      whenCalledWithRegistrations: [],
    };
  }

  private _defaultMockState(): MockFunctionState {
    return {
      calls: [],
      contexts: [],
      instances: [],
      invocationCallOrder: [],
      results: [],
    };
  }

  private _makeComponent<T extends Record<string, any>>(
    metadata: MockMetadata<T, 'object'>,
    restore?: () => void,
  ): T;
  private _makeComponent<T extends Array<unknown>>(
    metadata: MockMetadata<T, 'array'>,
    restore?: () => void,
  ): T;
  private _makeComponent<T extends RegExp>(
    metadata: MockMetadata<T, 'regexp'>,
    restore?: () => void,
  ): T;
  private _makeComponent<T>(
    metadata: MockMetadata<T, 'constant' | 'collection' | 'null' | 'undefined'>,
    restore?: () => void,
  ): T;
  private _makeComponent<T extends UnknownFunction>(
    metadata: MockMetadata<T, 'function'>,
    restore?: () => void,
  ): Mock<T>;
  private _makeComponent<T>(
    metadata: MockMetadata<T>,
    restore?: () => void,
  ): Record<string, any>;
  private _makeComponent<T extends UnknownFunction>(
    metadata: MockMetadata<T>,
    restore?: () => void,
  ): Record<string, any> | Array<unknown> | RegExp | T | Mock | undefined {
    if (metadata.type === 'object') {
      return new this._environmentGlobal.Object();
    }
    if (metadata.type === 'array') {
      return new this._environmentGlobal.Array();
    }
    if (metadata.type === 'regexp') {
      return new this._environmentGlobal.RegExp('');
    }
    if (
      metadata.type &&
      ['constant', 'collection', 'null', 'undefined'].includes(metadata.type)
    ) {
      return metadata.value;
    }
    if (metadata.type === 'function') {
      const prototype = metadata.members?.prototype?.members ?? {};
      const prototypeSlots = this._getSlots(prototype);
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      const mocker = this;
      const mockConstructor = matchArity(function (
        this: ReturnType<T>,
        ...args: Parameters<T>
      ) {
        const mockState = mocker._ensureMockState(f);
        const mockConfig = mocker._ensureMockConfig(f);
        mockState.instances.push(this);
        mockState.contexts.push(this);
        mockState.calls.push(args);
        // Create and record an "incomplete" mock result immediately upon
        // calling rather than waiting for the mock to return. This avoids
        // issues caused by recursion where results can be recorded in the
        // wrong order.
        const mockResult: MockFunctionResult = {
          type: 'incomplete',
          value: undefined,
        };
        mockState.results.push(mockResult);
        mockState.invocationCallOrder.push(mocker._invocationCallCounter++);

        // Will be set to the return value of the mock if an error is not thrown
        let finalReturnValue;
        // Will be set to the error that is thrown by the mock (if it throws)
        let thrownError;
        // Will be set to true if the mock throws an error. The presence of a
        // value in `thrownError` is not a 100% reliable indicator because a
        // function could throw a value of undefined.
        let callDidThrowError = false;

        try {
          // The bulk of the implementation is wrapped in an immediately
          // executed arrow function so the return value of the mock function
          // can be easily captured and recorded, despite the many separate
          // return points within the logic.
          finalReturnValue = (() => {
            if (this instanceof f) {
              // This is probably being called as a constructor
              for (const slot of prototypeSlots) {
                // Copy prototype methods to the instance to make
                // it easier to interact with mock instance call and
                // return values
                if (prototype[slot].type !== 'function') {
                  continue;
                }

                // @ts-expect-error no index signature
                const protoImpl = this[slot];
                // @ts-expect-error no index signature
                this[slot] = mocker.generateFromMetadata(prototype[slot]);
                // @ts-expect-error no index signature
                this[slot]._protoImpl = protoImpl;
              }

              // Run the mock constructor implementation
              const mockImpl =
                mockConfig.specificMockImpls.length > 0
                  ? mockConfig.specificMockImpls.shift()
                  : mockConfig.mockImpl;
              return mockImpl && mockImpl.apply(this, arguments);
            }

            // If mockImplementationOnce()/mockImplementation() is last set,
            // implementation use the mock
            let specificMockImpl = mockConfig.specificMockImpls.shift();
            if (specificMockImpl === undefined) {
              specificMockImpl = mockConfig.mockImpl;
            }
            if (specificMockImpl) {
              return specificMockImpl.apply(this, arguments);
            }
            // Otherwise use prototype implementation
            if (f._protoImpl) {
              return f._protoImpl.apply(this, arguments);
            }

            return undefined;
          })();
        } catch (error) {
          // Store the thrown error so we can record it, then re-throw it.
          thrownError = error;
          callDidThrowError = true;
          throw error;
        } finally {
          // Record the result of the function.
          // NOTE: Intentionally NOT pushing/indexing into the array of mock
          //       results here to avoid corrupting results data if mockClear()
          //       is called during the execution of the mock.
          // @ts-expect-error reassigning 'incomplete'
          mockResult.type = callDidThrowError ? 'throw' : 'return';
          mockResult.value = callDidThrowError ? thrownError : finalReturnValue;
        }

        return finalReturnValue;
      }, metadata.length || 0);

      const f = this._createMockFunction(metadata, mockConstructor) as Mock;
      f._isMockFunction = true;
      if (restore === undefined) {
        this._manualMockCreationScope?.add(f);
      }
      // Only mocks with a whenCalledWith branch need a dispatcher. Keep its
      // identity across resets so we can distinguish it from a user implementation.
      let dispatcherImpl: Function | undefined;
      f.getMockImplementation = () => {
        const mockConfig = this._ensureMockConfig(f);
        // The dispatcher is internal — surface the user's underlying impl.
        if (mockConfig.mockImpl === dispatcherImpl) {
          return mockConfig.fallbackImpl as T;
        }
        return mockConfig.mockImpl as T;
      };

      Object.defineProperty(f, 'mock', {
        configurable: false,
        enumerable: true,
        get: () => this._ensureMockState(f),
        set: val => this._mockState.set(f, val),
      });

      f.mockClear = () => {
        this._mockState.delete(f);
        return f;
      };

      f.mockReset = () => {
        f.mockClear();
        this._resetWhenCalledWithSubMocks(f);
        if (getWeakMapEntry(this._manualMockDefaults, f)) {
          // Shadow the module's defaults only until the next resetAllMocks.
          setWeakMapEntry(
            this._mockConfigRegistry,
            f,
            this._defaultMockConfig(),
          );
        } else {
          this._mockConfigRegistry.delete(f);
        }
        return f;
      };

      f.mockRestore = () => {
        f.mockReset();
        if (!restore || this._hasNewerSpy(restore)) {
          return;
        }

        restore();
        this._spyState.delete(restore);
      };

      f.mockReturnValueOnce = (value: ReturnType<T>) =>
        // next function call will return this value or default return value
        f.mockImplementationOnce(() => value);

      f.mockResolvedValueOnce = (value: ResolveType<T>) =>
        f.mockImplementationOnce(() =>
          this._environmentGlobal.Promise.resolve(value),
        );

      f.mockRejectedValueOnce = (value: unknown) =>
        f.mockImplementationOnce(() =>
          this._environmentGlobal.Promise.reject(value),
        );

      f.mockReturnValue = (value: ReturnType<T>) =>
        // next function call will return specified return value or this one
        f.mockImplementation(() => value);

      f.mockResolvedValue = (value: ResolveType<T>) =>
        f.mockImplementation(() =>
          this._environmentGlobal.Promise.resolve(value),
        );

      f.mockRejectedValue = (value: unknown) =>
        f.mockImplementation(() =>
          this._environmentGlobal.Promise.reject(value),
        );

      f.mockImplementationOnce = (fn: T) => {
        // next function call will use this mock implementation return value
        // or default mock implementation return value
        const mockConfig = this._ensureMockConfig(f);
        mockConfig.specificMockImpls.push(fn);
        return f;
      };

      f.withImplementation = withImplementation.bind(this);
      if (this._environmentGlobal.Symbol.dispose) {
        f[this._environmentGlobal.Symbol.dispose] = f.mockRestore;
      }

      function withImplementation(fn: T, callback: () => void): void;
      function withImplementation(
        fn: T,
        callback: () => Promise<unknown>,
      ): Promise<void>;
      function withImplementation(
        this: ModuleMocker,
        fn: T,
        callback: (() => void) | (() => Promise<unknown>),
      ): void | Promise<void> {
        const mockConfig = this._ensureMockConfig(f);
        const stack = (mockConfig.implementationStack ??= []);
        const previous = {
          fallbackImpl: mockConfig.fallbackImpl,
          mockImpl: mockConfig.mockImpl,
          specificMockImpls: mockConfig.specificMockImpls,
        };
        stack.push(previous);
        mockConfig.mockImpl = fn;
        mockConfig.specificMockImpls = [];

        const restore = () => {
          const index = stack.lastIndexOf(previous);
          // If a later override is active, update what it will restore.
          const target = stack[index + 1] ?? mockConfig;
          stack.splice(index, 1);
          target.specificMockImpls = previous.specificMockImpls;
          if (
            dispatcherImpl &&
            previous.mockImpl !== dispatcherImpl &&
            target.mockImpl === dispatcherImpl
          ) {
            // A new branch stays active with the enclosing implementation as fallback.
            target.fallbackImpl = previous.mockImpl;
          } else {
            target.mockImpl = previous.mockImpl;
            target.fallbackImpl = previous.fallbackImpl;
          }
        };

        try {
          const returnedValue = callback();

          if (isPromise(returnedValue)) {
            return this._environmentGlobal.Promise.resolve(returnedValue).then(
              () => {
                restore();
              },
              error => {
                restore();
                throw error;
              },
            );
          }
        } catch (error) {
          restore();
          throw error;
        }

        restore();
      }

      f.mockImplementation = (fn: T) => {
        // next function call will use mock implementation return value;
        // when whenCalledWith routing is active, set the fall-through instead
        const mockConfig = this._ensureMockConfig(f);
        if (dispatcherImpl && mockConfig.mockImpl === dispatcherImpl) {
          mockConfig.fallbackImpl = fn;
        } else {
          mockConfig.mockImpl = fn;
        }
        return f;
      };

      f.whenCalledWith = (...args: FunctionParameters<T>) => {
        dispatcherImpl ??= this._makeWhenDispatcherImpl(f);
        const mockConfig = this._ensureMockConfig(f);

        // If the user replaced our dispatcher (e.g. via mockImplementation),
        // reinstall it with their new mockImpl as the fallback. Keep prior
        // registrations — re-arming a fallback shouldn't silently drop them.
        if (mockConfig.mockImpl !== dispatcherImpl) {
          mockConfig.fallbackImpl = mockConfig.mockImpl;
          mockConfig.mockImpl = dispatcherImpl;
        }

        const subMock = this._makeComponent({type: 'function'}) as Mock<T>;
        // Module defaults capture branches through their owning mock. A branch
        // added to an ordinary mock or spy must not become a manual default.
        this._manualMockCreationScope?.delete(subMock);
        mockConfig.whenCalledWithRegistrations.push({matchers: args, subMock});
        return subMock;
      };

      f.mockReturnThis = () =>
        f.mockImplementation(function (this: ReturnType<T>) {
          return this;
        });

      f.mockName = (name: string) => {
        if (name) {
          const mockConfig = this._ensureMockConfig(f);
          mockConfig.mockName = name;
        }
        return f;
      };

      f.getMockName = () => {
        const mockConfig = this._ensureMockConfig(f);
        return mockConfig.mockName || 'jest.fn()';
      };

      if (metadata.mockImpl) {
        f.mockImplementation(metadata.mockImpl);
      }

      return f;
    }

    const unknownType = metadata.type || 'undefined type';
    throw new Error(`Unrecognized type ${unknownType}`);
  }

  private _createMockFunction<T extends UnknownFunction>(
    metadata: MockMetadata<T>,
    mockConstructor: Function,
  ): Function {
    let name = metadata.name;
    if (!name) {
      return mockConstructor;
    }

    // Preserve `name` property of mocked function.
    const boundFunctionPrefix = 'bound ';
    let bindCall = '';
    // if-do-while for perf reasons. The common case is for the if to fail.
    if (name.startsWith(boundFunctionPrefix)) {
      do {
        name = name.slice(boundFunctionPrefix.length);
        // Call bind() just to alter the function name.
        bindCall = '.bind(null)';
      } while (name && name.startsWith(boundFunctionPrefix));
    }

    // Special case functions named `mockConstructor` to guard for infinite loops
    if (name === MOCK_CONSTRUCTOR_NAME) {
      return mockConstructor;
    }

    if (
      // It's a syntax error to define functions with a reserved keyword as name
      RESERVED_KEYWORDS.has(name) ||
      // It's also a syntax error to define functions with a name that starts with a number
      /^\d/.test(name)
    ) {
      name = `$${name}`;
    }

    // It's also a syntax error to define a function with a reserved character
    // as part of it's name.
    if (FUNCTION_NAME_RESERVED_PATTERN.test(name)) {
      name = name.replaceAll(FUNCTION_NAME_RESERVED_REPLACE, '$');
    }

    const body =
      `return function ${name}() {` +
      `  return ${MOCK_CONSTRUCTOR_NAME}.apply(this,arguments);` +
      `}${bindCall}`;
    const createConstructor = new this._environmentGlobal.Function(
      MOCK_CONSTRUCTOR_NAME,
      body,
    );

    return createConstructor(mockConstructor);
  }

  private _generateMock<T>(
    metadata: MockMetadata<T>,
    callbacks: Array<Function>,
    refs: Record<
      number,
      Record<string, any> | Array<unknown> | RegExp | T | Mock | undefined
    >,
  ): Mocked<T> {
    const mock = this._makeComponent(metadata);
    if (metadata.refID != null) {
      refs[metadata.refID] = mock;
    }

    for (const slot of this._getSlots(metadata.members)) {
      const slotMetadata = (metadata.members && metadata.members[slot]) || {};
      if (slotMetadata.ref == null) {
        mock[slot] = this._generateMock(slotMetadata, callbacks, refs);
      } else {
        callbacks.push(
          (function (ref) {
            return () => (mock[slot] = refs[ref]);
          })(slotMetadata.ref),
        );
      }
    }

    if (
      metadata.type !== 'undefined' &&
      metadata.type !== 'null' &&
      mock.prototype &&
      typeof mock.prototype === 'object'
    ) {
      mock.prototype.constructor = mock;
    }

    return mock as Mocked<T>;
  }

  /**
   * Check whether the given property of an object has been already replaced.
   */
  private _findReplacedProperty<T extends object, K extends keyof T>(
    object: T,
    propertyKey: K,
  ): ReplacedPropertyRestorer<T, K> | undefined {
    const property = normalizePropertyKey(propertyKey);
    for (const spyState of this._spyState) {
      if (
        'replaced' in spyState &&
        spyState.object === object &&
        spyState.property === property
      ) {
        return spyState as ReplacedPropertyRestorer<T, K>;
      }
    }

    return;
  }

  /**
   * Whether a spy or a replaced property has been restored, and the property
   * has another one since then that restoring it again would remove.
   */
  private _hasNewerSpy(restore: SpyRestorer): boolean {
    let hasNewerSpy = false;
    for (const other of this._spyState) {
      if (other === restore) {
        return false;
      }
      if (
        other.object === restore.object &&
        other.property === restore.property
      ) {
        hasNewerSpy = true;
      }
    }
    return hasNewerSpy;
  }

  /**
   * @see README.md
   * @param metadata Metadata for the mock in the schema returned by the
   * getMetadata method of this module.
   */
  generateFromMetadata<T>(metadata: MockMetadata<T>): Mocked<T> {
    const callbacks: Array<Function> = [];
    const refs = {};
    const mock = this._generateMock<T>(metadata, callbacks, refs);
    for (const setter of callbacks) setter();
    return mock;
  }

  /**
   * @see README.md
   * @param component The component for which to retrieve metadata.
   */
  getMetadata<T = unknown>(
    component: T,
    _refs?: Map<T, number>,
  ): MockMetadata<T> | null {
    const refs = _refs || new Map<T, number>();
    const ref = refs.get(component);
    if (ref != null) {
      return {ref};
    }

    const type = getType(component);
    if (!type) {
      return null;
    }

    const metadata: MockMetadata<T> = {type};
    if (['constant', 'collection', 'undefined', 'null'].includes(type)) {
      metadata.value = component;
      return metadata;
    }
    if (type === 'function') {
      // @ts-expect-error component is a function so it has a name, but not
      // necessarily a string: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/name#function_names_in_classes
      const componentName = component.name;
      if (typeof componentName === 'string') {
        metadata.name = componentName;
      }
      if (this.isMockFunction(component)) {
        metadata.mockImpl = component.getMockImplementation() as T;
      }
    }

    metadata.refID = refs.size;
    refs.set(component, metadata.refID);

    let members: Record<string, MockMetadata<T>> | null = null;
    // Leave arrays alone
    if (type !== 'array') {
      // @ts-expect-error component is object
      for (const slot of this._getSlots(component)) {
        if (
          type === 'function' &&
          this.isMockFunction(component) &&
          slot.startsWith('mock')
        ) {
          continue;
        }
        // @ts-expect-error no index signature
        const slotMetadata = this.getMetadata<T>(component[slot], refs);
        if (!slotMetadata) {
          continue;
        }

        if (!members) {
          members = {};
        }
        members[slot] = slotMetadata;
      }
    }

    if (members) {
      metadata.members = members;
    }

    return metadata;
  }

  isMockFunction<T extends FunctionLike = UnknownFunction>(
    fn: MockInstance<T>,
  ): fn is MockInstance<T>;
  isMockFunction<P extends Array<unknown>, R>(
    fn: (...args: P) => R,
  ): fn is Mock<(...args: P) => R>;
  isMockFunction(fn: unknown): fn is Mock<UnknownFunction>;
  isMockFunction(fn: unknown): fn is Mock<UnknownFunction> {
    return fn != null && (fn as Mock)._isMockFunction === true;
  }

  fn<T extends FunctionLike = UnknownFunction>(implementation?: T): Mock<T> {
    const length = implementation ? implementation.length : 0;
    const fn = this._makeComponent<T>({
      length,
      type: 'function',
    });
    if (implementation) {
      fn.mockImplementation(implementation);
    }
    return fn;
  }

  spyOn<
    T extends object,
    K extends PropertyLikeKeys<T>,
    V extends Required<T>[K],
    A extends 'get' | 'set',
  >(
    object: T,
    methodKey: K,
    accessType: A,
  ): A extends 'get'
    ? SpiedGetter<V>
    : A extends 'set'
      ? SpiedSetter<V>
      : never;

  spyOn<
    T extends object,
    K extends ConstructorLikeKeys<T> | MethodLikeKeys<T>,
    V extends Required<T>[K],
  >(
    object: T,
    methodKey: K,
  ): V extends ClassLike | FunctionLike ? Spied<V> : never;

  spyOn<T extends object>(
    object: T,
    methodKey: keyof T,
    accessType?: 'get' | 'set',
  ): MockInstance {
    if (
      object == null ||
      (typeof object !== 'object' && typeof object !== 'function')
    ) {
      throw new Error(
        `Cannot use spyOn on a primitive value; ${this._typeOf(object)} given`,
      );
    }

    if (methodKey == null) {
      throw new Error('No property name supplied');
    }

    if (accessType) {
      return this._spyOnProperty(object, methodKey, accessType);
    }

    const original = object[methodKey];

    if (!original) {
      throw new Error(
        `Property \`${String(
          methodKey,
        )}\` does not exist in the provided object`,
      );
    }

    if (!this.isMockFunction(original)) {
      if (typeof original !== 'function') {
        throw new TypeError(
          `Cannot spy on the \`${String(
            methodKey,
          )}\` property because it is not a function; ${this._typeOf(
            original,
          )} given instead.${
            typeof original === 'object'
              ? ''
              : ` If you are trying to mock a property, use \`jest.replaceProperty(object, '${String(
                  methodKey,
                )}', value)\` instead.`
          }`,
        );
      }

      const isMethodOwner = Object.prototype.hasOwnProperty.call(
        object,
        methodKey,
      );

      let descriptor = Object.getOwnPropertyDescriptor(object, methodKey);
      let proto = Object.getPrototypeOf(object);

      while (!descriptor && proto !== null) {
        descriptor = Object.getOwnPropertyDescriptor(proto, methodKey);
        proto = Object.getPrototypeOf(proto);
      }

      const restore = () => {
        // `jest.useRealTimers()` has already put the real timer back.
        if (object[methodKey] !== mock && isRemovedFakeTimer(original)) {
          return;
        }

        if (!isMethodOwner) {
          delete object[methodKey];
        } else if (descriptor?.get) {
          Object.defineProperty(object, methodKey, descriptor);
        } else {
          object[methodKey] = original;
        }
      };
      restore.object = object;
      restore.property = normalizePropertyKey(methodKey);
      const mock = this._makeComponent({type: 'function'}, restore);

      if (descriptor?.get) {
        Object.defineProperty(object, methodKey, {
          ...descriptor,
          get: () => mock,
        });
      } else {
        // @ts-expect-error overriding original method with a Mock
        object[methodKey] = mock;
      }
      this._spyState.add(restore);

      mock.mockImplementation(function (this: unknown) {
        return original.apply(this, arguments);
      });
    }

    return object[methodKey] as Mock;
  }

  private _spyOnProperty<T extends object>(
    object: T,
    propertyKey: keyof T,
    accessType: 'get' | 'set',
  ): MockInstance {
    let descriptor = Object.getOwnPropertyDescriptor(object, propertyKey);
    const isPropertyOwner = descriptor !== undefined;
    let proto = Object.getPrototypeOf(object);

    while (!descriptor && proto !== null) {
      descriptor = Object.getOwnPropertyDescriptor(proto, propertyKey);
      proto = Object.getPrototypeOf(proto);
    }

    if (!descriptor) {
      throw new Error(
        `Property \`${String(
          propertyKey,
        )}\` does not exist in the provided object`,
      );
    }

    if (!descriptor.configurable) {
      throw new Error(
        `Property \`${String(propertyKey)}\` is not declared configurable`,
      );
    }

    if (!descriptor[accessType]) {
      throw new Error(
        `Property \`${String(
          propertyKey,
        )}\` does not have access type ${accessType}`,
      );
    }

    const original = descriptor[accessType];

    if (!this.isMockFunction(original)) {
      if (typeof original !== 'function') {
        throw new TypeError(
          `Cannot spy on the ${String(
            propertyKey,
          )} property because it is not a function; ${this._typeOf(
            original,
          )} given instead.${
            typeof original === 'object'
              ? ''
              : ` If you are trying to mock a property, use \`jest.replaceProperty(object, '${String(
                  propertyKey,
                )}', value)\` instead.`
          }`,
        );
      }

      // Share a descriptor so restoring one accessor cannot reinstall a spy
      // already restored on the other side of the same property.
      const property = normalizePropertyKey(propertyKey);
      const otherAccessType = accessType === 'get' ? 'set' : 'get';
      const other = descriptor[otherAccessType];
      const otherState = other && this._accessorSpies.get(other);
      const state =
        otherState?.object === object && otherState.property === property
          ? otherState
          : {descriptor, isPropertyOwner, object, property};

      const restore = () => {
        if (state.descriptor[accessType] !== spy) {
          return;
        }
        const restored = {...state.descriptor, [accessType]: original};
        const remaining = restored[otherAccessType];
        if (
          state.isPropertyOwner ||
          (remaining && this._accessorSpies.get(remaining) === state)
        ) {
          Object.defineProperty(object, propertyKey, restored);
        } else {
          // The last spy on an inherited property must expose the prototype again.
          delete object[propertyKey];
        }
        state.descriptor = restored;
        this._accessorSpies.delete(spy);
        this._spyState.delete(restore);
      };

      const spy = this._makeComponent({type: 'function'}, restore);
      spy.mockImplementation(function (this: unknown) {
        // @ts-expect-error - wrong context
        return original.apply(this, arguments);
      });
      const spied = {...state.descriptor, [accessType]: spy};
      Object.defineProperty(object, propertyKey, spied);
      state.descriptor = spied;
      this._accessorSpies.set(spy, state);
      this._spyState.add(restore);
      return spy;
    }

    return descriptor[accessType] as Mock;
  }

  replaceProperty<T extends object, K extends keyof T>(
    object: T,
    propertyKey: K,
    value: T[K],
  ): Replaced<T[K]> {
    if (
      object == null ||
      (typeof object !== 'object' && typeof object !== 'function')
    ) {
      throw new Error(
        `Cannot use replaceProperty on a primitive value; ${this._typeOf(
          object,
        )} given`,
      );
    }

    if (propertyKey == null) {
      throw new Error('No property name supplied');
    }

    let descriptor = Object.getOwnPropertyDescriptor(object, propertyKey);
    let proto = Object.getPrototypeOf(object);
    while (!descriptor && proto !== null) {
      descriptor = Object.getOwnPropertyDescriptor(proto, propertyKey);
      proto = Object.getPrototypeOf(proto);
    }
    if (!descriptor) {
      throw new Error(
        `Property \`${String(
          propertyKey,
        )}\` does not exist in the provided object`,
      );
    }
    if (!descriptor.configurable) {
      throw new Error(
        `Property \`${String(propertyKey)}\` is not declared configurable`,
      );
    }

    if (descriptor.get !== undefined) {
      throw new Error(
        `Cannot replace the \`${String(
          propertyKey,
        )}\` property because it has a getter. Use \`jest.spyOn(object, '${String(
          propertyKey,
        )}', 'get').mockReturnValue(value)\` instead.`,
      );
    }

    if (descriptor.set !== undefined) {
      throw new Error(
        `Cannot replace the \`${String(
          propertyKey,
        )}\` property because it has a setter. Use \`jest.spyOn(object, '${String(
          propertyKey,
        )}', 'set').mockReturnValue(value)\` instead.`,
      );
    }

    if (typeof descriptor.value === 'function') {
      throw new TypeError(
        `Cannot replace the \`${String(
          propertyKey,
        )}\` property because it is a function. Use \`jest.spyOn(object, '${String(
          propertyKey,
        )}')\` instead.`,
      );
    }

    const existingRestore = this._findReplacedProperty(object, propertyKey);

    if (existingRestore) {
      return existingRestore.replaced.replaceValue(value);
    }

    const isPropertyOwner = Object.prototype.hasOwnProperty.call(
      object,
      propertyKey,
    );
    const originalValue = descriptor.value;

    const restore: ReplacedPropertyRestorer<T, K> = () => {
      if (isPropertyOwner) {
        object[propertyKey] = originalValue;
      } else {
        delete object[propertyKey];
      }
    };

    const replaced: Replaced<T[K]> = {
      replaceValue: value => {
        object[propertyKey] = value;

        return replaced;
      },

      restore: () => {
        if (this._hasNewerSpy(restore)) {
          return;
        }

        restore();

        this._spyState.delete(restore);
      },
    };

    restore.object = object;
    restore.property = normalizePropertyKey(propertyKey);
    restore.replaced = replaced;

    replaced.replaceValue(value);
    this._spyState.add(restore);

    return replaced;
  }

  clearAllMocks(): void {
    this._mockState = new WeakMap();
  }

  /**
   * Walks the own keys of `scope` and calls `.mockClear()` on each value that
   * is a Jest mock function. Used by `resetModules` to clear mocks that user
   * code installed directly on the test environment's global object (where
   * the mock-fn registry doesn't see them). Accessor properties are skipped:
   * reading one runs its getter, which can load a module after the test file
   * has finished. A mock assigned to the global is a data property.
   */
  clearMocksOnScope(scope: object): void {
    for (const key of Object.keys(scope)) {
      const descriptor = Object.getOwnPropertyDescriptor(scope, key);
      if (descriptor === undefined || !('value' in descriptor)) {
        continue;
      }
      const value: unknown = descriptor.value;
      // Gate on `'_isMockFunction' in value` first: that uses the `has` trap
      // and won't fire a throwing getter on the value (e.g. a user Proxy on
      // `globalThis`).
      // `isMockFunction` reads `._isMockFunction` directly, so we only call
      // it once we know the property exists. The extra `typeof mockClear`
      // guard rejects forged values that set the marker but aren't real Jest
      // mocks.
      if (
        value != null &&
        (typeof value === 'object' || typeof value === 'function') &&
        '_isMockFunction' in value &&
        this.isMockFunction(value) &&
        typeof (value as Mock).mockClear === 'function'
      ) {
        (value as Mock).mockClear();
      }
    }
  }

  /**
   * Execute one synchronous module-creation scope. Manual CommonJS modules
   * record their newly created non-spy mocks only after successful evaluation.
   * Nested ordinary/factory module loads suspend the enclosing capture.
   */
  withManualMockCreationScope<T>(capture: boolean, action: () => T): T {
    const previous = this._manualMockCreationScope;
    if (!capture && previous === undefined) {
      return action();
    }
    const created = capture ? new Set<Mock>() : undefined;
    this._manualMockCreationScope = created;
    try {
      const result = action();
      if (created) {
        for (const mock of created) {
          this.markMockAsManualMock(mock);
        }
      }
      return result;
    } finally {
      this._manualMockCreationScope = previous;
    }
  }

  /**
   * Internal hook for jest-runtime: record a mock created while loading a
   * manual `__mocks__` module, together with the implementation it has once
   * loading finished. Only these mocks get their initial implementation back
   * from `resetAllMocks()`; regular `jest.fn()` mocks keep the documented
   * reset behaviour.
   */
  markMockAsManualMock(mock: unknown): void {
    if (!this.isMockFunction(mock)) {
      return;
    }
    const pending = [mock];
    while (pending.length > 0) {
      const current = pending.pop()!;
      if (getWeakMapEntry(this._manualMockDefaults, current)) continue;
      const config = this._ensureMockConfig(current);
      const branches = [...config.whenCalledWithRegistrations];
      setWeakMapEntry(this._manualMockDefaults, current, {
        fallbackImpl: config.fallbackImpl,
        mockImpl: config.mockImpl,
        whenCalledWithRegistrations: branches,
      });
      for (const {subMock} of branches) pending.push(subMock);
    }
  }

  resetAllMocks(): void {
    this._mockConfigRegistry = new WeakMap();
    this._mockState = new WeakMap();
  }

  restoreAllMocks(): void {
    for (const restore of this._spyState) restore();
    this._spyState = new Set();
  }

  private _typeOf(value: unknown): string {
    return value == null ? `${value}` : typeof value;
  }

  mocked<T extends object>(source: T, options?: {shallow: false}): Mocked<T>;
  mocked<T extends object>(
    source: T,
    options: {shallow: true},
  ): MockedShallow<T>;
  mocked<T extends object>(
    source: T,
    _options?: {shallow: boolean},
  ): Mocked<T> | MockedShallow<T> {
    return source as Mocked<T> | MockedShallow<T>;
  }
}

const JestMock = new ModuleMocker(globalThis);

export const fn = JestMock.fn.bind(JestMock);
export const spyOn = JestMock.spyOn.bind(JestMock);
export const mocked = JestMock.mocked.bind(JestMock);
export const replaceProperty = JestMock.replaceProperty.bind(JestMock);
