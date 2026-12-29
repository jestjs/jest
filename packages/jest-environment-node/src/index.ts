/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {type Context, constants, createContext, runInContext} from 'node:vm';
import type {
  EnvironmentContext,
  JestEnvironment,
  JestEnvironmentConfig,
} from '@jest/environment';
import {LegacyFakeTimers, ModernFakeTimers} from '@jest/fake-timers';
import type {Config, Global} from '@jest/types';
import {ModuleMocker} from 'jest-mock';
import {
  type DeletionMode,
  deleteProperties,
  initializeGarbageCollectionUtils,
  installCommonGlobals,
  protectProperties,
} from 'jest-util';
import {logValidationWarning} from 'jest-validate';

type Timer = {
  id: number;
  ref: () => Timer;
  unref: () => Timer;
};

// some globals we do not want, either because deprecated or we set it ourselves
const denyList = new Set([
  'GLOBAL',
  'root',
  'global',
  'globalThis',
  'Buffer',
  'ArrayBuffer',
  'Uint8Array',
  // if env is loaded within a jest test
  'jest-symbol-do-not-touch',
]);

type GlobalProperties = Array<keyof typeof globalThis>;

// Storage proxies (Node 25+) emit a warning on any Reflect.get access when
// --localstorage-file is not set. We install them as non-caching passthrough
// getters, which GlobalsCleaner doesn't read.
const storageGlobals = new Set(['localStorage', 'sessionStorage']);

// Reading the property descriptor of any of these makes Node load undici.
const undiciGlobals = new Set([
  'CloseEvent',
  'ErrorEvent',
  'EventSource',
  'FormData',
  'Headers',
  'MessageEvent',
  'Request',
  'Response',
  'WebSocket',
]);

function getGlobalDescriptor(
  property: keyof typeof globalThis,
): PropertyDescriptor | undefined {
  if (undiciGlobals.has(property)) {
    return {
      configurable: true,
      enumerable: Object.prototype.propertyIsEnumerable.call(
        globalThis,
        property,
      ),
    };
  }
  return Object.getOwnPropertyDescriptor(globalThis, property);
}

const nodeGlobals = new Map(
  (Object.getOwnPropertyNames(globalThis) as GlobalProperties)
    .filter(global => !denyList.has(global as string))
    .map(nodeGlobalsKey => {
      const descriptor = getGlobalDescriptor(nodeGlobalsKey);

      if (!descriptor) {
        throw new Error(
          `No property descriptor for ${nodeGlobalsKey}, this is a bug in Jest.`,
        );
      }

      return [nodeGlobalsKey, descriptor];
    }),
);

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

const timerIdToRef = (id: number) => ({
  id,
  ref() {
    return this;
  },
  unref() {
    return this;
  },
});

const timerRefToId = (timer: Timer): number | undefined => timer?.id;

export default class NodeEnvironment implements JestEnvironment<Timer> {
  context: Context | null;
  fakeTimers: LegacyFakeTimers<Timer> | null;
  fakeTimersModern: ModernFakeTimers | null;
  global: Global.Global;
  moduleMocker: ModuleMocker | null;
  customExportConditions = ['node', 'node-addons'];
  private readonly _configuredExportConditions?: Array<string>;
  private _globalsCleaner: GlobalsCleaner | null;

  // while `context` is unused, it should always be passed
  constructor(config: JestEnvironmentConfig, _context: EnvironmentContext) {
    const {projectConfig} = config;

    // The host global is shared with the test files that ran before in this
    // process, so without a mode of its own a file would use theirs.
    const globalsCleanupMode = initializeGarbageCollectionUtils(
      globalThis,
      readGlobalsCleanupConfig(projectConfig) ?? 'soft',
    );

    // Node intercepts every read of a global in a contextified object, even of
    // built-ins such as `Object`, which makes each one about 100 times slower.
    this.context = createContext(constants.DONT_CONTEXTIFY);
    // V8 lazily initializes Temporal in the host realm if global cleanup protection
    // inspects its descriptor first. This breaks instanceof checks in the test realm:
    // Date.prototype.toTemporalInstant() returns a test-realm Instant, but Temporal.Instant
    // is a host-realm constructor. Initialize Temporal inside the sandbox to keep them aligned.
    const global = runInContext(
      'typeof Temporal; this',
      Object.assign(this.context, projectConfig.testEnvironmentOptions),
    ) as Global.Global;
    this.global = global;

    const contextGlobals = new Set(
      Object.getOwnPropertyNames(global) as GlobalProperties,
    );
    for (const [nodeGlobalsKey, descriptor] of nodeGlobals) {
      // Reading an accessor global resolves it - on Node 26 the builtin modules
      // are lazy globals, so this would load every one of them (and emit their
      // deprecation warnings) for each environment. Those are protected when the
      // sandbox resolves them instead.
      if ('value' in descriptor) {
        protectProperties(descriptor.value);
      }
      if (!contextGlobals.has(nodeGlobalsKey)) {
        if (storageGlobals.has(nodeGlobalsKey as string)) {
          Object.defineProperty(global, nodeGlobalsKey, {
            configurable: true,
            enumerable: descriptor.enumerable,
            get: () => globalThis[nodeGlobalsKey],
            set(value) {
              Object.defineProperty(global, nodeGlobalsKey, {
                configurable: true,
                enumerable: descriptor.enumerable,
                value,
                writable: true,
              });
            },
          });
        } else if (descriptor.configurable) {
          Object.defineProperty(global, nodeGlobalsKey, {
            configurable: true,
            enumerable: descriptor.enumerable,
            get() {
              const value = globalThis[nodeGlobalsKey];

              protectProperties(value);

              // override lazy getter
              Object.defineProperty(global, nodeGlobalsKey, {
                configurable: true,
                enumerable: descriptor.enumerable,
                value,
                writable: true,
              });

              return value;
            },
            set(value: unknown) {
              // override lazy getter
              Object.defineProperty(global, nodeGlobalsKey, {
                configurable: true,
                enumerable: descriptor.enumerable,
                value,
                writable: true,
              });
            },
          });
        } else if ('value' in descriptor) {
          Object.defineProperty(global, nodeGlobalsKey, {
            configurable: false,
            enumerable: descriptor.enumerable,
            value: descriptor.value,
            writable: descriptor.writable,
          });
        } else {
          Object.defineProperty(global, nodeGlobalsKey, {
            configurable: false,
            enumerable: descriptor.enumerable,
            get: descriptor.get,
            set: descriptor.set,
          });
        }
      }
    }

    // Protects the global object itself, which a test can put on another global
    // inside a proxy. Protecting nested values would reach `Object.prototype`, and
    // every object created by a test would inherit that protection.
    protectProperties(global, [], 0);
    global.global = global;
    global.Buffer = Buffer;
    global.ArrayBuffer = ArrayBuffer;
    // TextEncoder (global or via 'util') references a Uint8Array constructor
    // different than the global one used by users in tests. This makes sure the
    // same constructor is referenced by both.
    global.Uint8Array = Uint8Array;

    installCommonGlobals(global, projectConfig.globals, globalsCleanupMode);

    if ('asyncDispose' in Symbol && !('asyncDispose' in global.Symbol)) {
      const globalSymbol = global.Symbol as unknown as SymbolConstructor;
      // @ts-expect-error - it's readonly - but we have checked above that it's not there
      globalSymbol.asyncDispose = globalSymbol.for('nodejs.asyncDispose');
      // @ts-expect-error - it's readonly - but we have checked above that it's not there
      globalSymbol.dispose = globalSymbol.for('nodejs.dispose');
    }

    // Node's error-message stack size is limited at 10, but it's pretty useful
    // to see more than that when a test fails.
    global.Error.stackTraceLimit = 100;

    if ('customExportConditions' in projectConfig.testEnvironmentOptions) {
      const {customExportConditions} = projectConfig.testEnvironmentOptions;
      if (
        Array.isArray(customExportConditions) &&
        customExportConditions.every(isString)
      ) {
        this._configuredExportConditions = customExportConditions;
      } else {
        throw new Error(
          'Custom export conditions specified but they are not an array of strings',
        );
      }
    }

    this.moduleMocker = new ModuleMocker(global);

    this.fakeTimers = new LegacyFakeTimers({
      config: projectConfig,
      global,
      moduleMocker: this.moduleMocker,
      timerConfig: {
        idToRef: timerIdToRef,
        refToId: timerRefToId,
      },
    });

    this.fakeTimersModern = new ModernFakeTimers({
      config: projectConfig,
      global,
    });

    this._globalsCleaner = new GlobalsCleaner(global, globalsCleanupMode);
  }

  // eslint-disable-next-line @typescript-eslint/no-empty-function
  async setup(): Promise<void> {}

  async teardown(): Promise<void> {
    if (this.fakeTimers) {
      this.fakeTimers.dispose();
    }
    if (this.fakeTimersModern) {
      this.fakeTimersModern.dispose();
    }
    this.context = null;
    this.fakeTimers = null;
    this.fakeTimersModern = null;
    this._globalsCleaner?.clear();
    this._globalsCleaner = null;
  }

  exportConditions(): Array<string> {
    return this._configuredExportConditions ?? this.customExportConditions;
  }

  getVmContext(): Context | null {
    return this.context;
  }
}

export const TestEnvironment = NodeEnvironment;

/**
 * Finds the values that a test file put on the global object, and deletes their
 * properties at environment teardown, to clean up memory and prevent leaks.
 */
class GlobalsCleaner {
  private readonly global: Global.Global;
  private readonly deletionMode: DeletionMode;
  private readonly initialValues: Set<unknown>;

  /**
   * Values that are on the global object at this point are never cleaned up,
   * even if a test replaces them and puts them back, as fake timers do.
   */
  constructor(global: Global.Global, deletionMode: DeletionMode) {
    this.global = global;
    this.deletionMode = deletionMode;
    this.initialValues = new Set(this.getValues());
  }

  /**
   * Deletes the properties of all other values on the global object, except for
   * those protected by {@link #protectProperties}.
   */
  clear(): void {
    for (const value of this.getValues()) {
      if (!this.initialValues.has(value)) {
        deleteProperties(value, this.deletionMode);
      }
    }
  }

  private getValues(): Array<unknown> {
    // Reads the descriptors, as reading an accessor could load a lazy global.
    return Reflect.ownKeys(this.global).map(
      key => Reflect.getOwnPropertyDescriptor(this.global, key)?.value,
    );
  }
}

function readGlobalsCleanupConfig(
  projectConfig: Config.ProjectConfig,
): DeletionMode | undefined {
  const rawConfig = projectConfig.testEnvironmentOptions.globalsCleanup;
  const config = rawConfig?.toString()?.toLowerCase();
  switch (config) {
    case 'off':
    case 'on':
    case 'soft':
      return config;
    default: {
      if (config !== undefined) {
        logValidationWarning(
          'testEnvironmentOptions.globalsCleanup',
          `Unknown value given: ${rawConfig}`,
          'Available options are: [on, soft, off]',
        );
      }
      return undefined;
    }
  }
}
