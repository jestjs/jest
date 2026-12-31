/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
/**
 * The symbol that is set on the global object to store the deletion mode.
 */
const DELETION_MODE_SYMBOL = Symbol.for('$$jest-deletion-mode');

/**
 * The symbol that is set on the global object if one of the previous modes was
 * not `off`.
 */
const HAD_DELETIONS_SYMBOL = Symbol.for('$$jest-had-deletions');

/**
 * The symbol that is set on objects to protect them from deletion.
 *
 * If the value is an empty array, then all properties will be protected.
 * If the value is an array of strings or symbols, then only those properties will be protected.
 */
const PROTECT_SYMBOL = Symbol.for('$$jest-protect-from-deletion');

/**
 *  - <b>off</b>: deletion is completely turned off.
 *  - <b>soft</b>: doesn't delete objects, but instead wraps their getter/setter with a deprecation warning. Skips arrays.
 *  - <b>on</b>: actually delete objects (using `delete`).
 */
export type DeletionMode = 'soft' | 'off' | 'on';

/**
 * Initializes the garbage collection utils with the given deletion mode.
 *
 * @param globalObject the global object on which to store the deletion mode.
 * @param deletionMode the deletion mode to use.
 *
 * @returns the mode that is in effect.
 */
export function initializeGarbageCollectionUtils(
  globalObject: typeof globalThis,
  deletionMode: DeletionMode = 'soft',
): DeletionMode {
  const previousMode: DeletionMode =
    Reflect.get(globalObject, DELETION_MODE_SYMBOL) ?? 'off';
  if (previousMode !== 'off') {
    Reflect.set(globalObject, HAD_DELETIONS_SYMBOL, true);
  }
  Reflect.set(globalObject, DELETION_MODE_SYMBOL, deletionMode);
  return deletionMode;
}

/**
 * Deletes all the properties from the given value (if it's an object),
 * unless the value was protected via {@link #protectProperties}.
 * In `soft` mode, arrays are left as they are.
 *
 * @param value the given value.
 * @param mode the deletion mode, by default the one that was initialized last.
 */
export function deleteProperties(
  value: unknown,
  mode: DeletionMode = getDeletionMode(),
): void {
  if (mode === 'off' || !canDeleteProperties(value)) {
    return;
  }

  // An accessor for each element of a large array takes seconds to define.
  if (mode === 'soft' && Array.isArray(value)) {
    return;
  }

  const protectedProperties = Reflect.get(value, PROTECT_SYMBOL);
  const isFullyProtected = protectedProperties?.length === 0;
  if (isFullyProtected) {
    return;
  }

  if (protectedProperties === undefined && Array.isArray(value)) {
    // Deletes all elements at once. The loop below deletes other properties.
    try {
      Reflect.set(value, 'length', 0);
    } catch {
      // The `set` trap of a proxy can throw. The loop deletes the elements then.
    }
  }

  const protectedKeys = getProtectedKeys(value, protectedProperties);
  for (const key of Reflect.ownKeys(value)) {
    if (key !== PROTECT_SYMBOL && !protectedKeys.includes(key)) {
      deleteProperty(value, key, mode);
    }
  }
}

/**
 * Protects the given value from being deleted by {@link #deleteProperties}.
 *
 * @param value The given value.
 * @param properties If the array contains any property,
 * then only these properties will be protected; otherwise if the array is empty,
 * all properties will be protected.
 * @param depth Determines how "deep" the protection should be.
 * A value of 0 means that only the top-most properties will be protected,
 * while a value larger than 0 means that deeper levels of nesting will be protected as well.
 */
export function protectProperties<T>(
  value: T,
  properties: Array<keyof T> = [],
  depth = 2,
): boolean {
  // An environment with another mode can still use the value and delete its
  // properties later.
  if (
    getDeletionMode() === 'off' &&
    !Reflect.get(globalThis, HAD_DELETIONS_SYMBOL)
  ) {
    return false;
  }

  if (
    depth >= 0 &&
    canDeleteProperties(value) &&
    !Reflect.has(value, PROTECT_SYMBOL)
  ) {
    const result = Reflect.defineProperty(value, PROTECT_SYMBOL, {
      configurable: true,
      enumerable: false,
      value: properties,
      writable: true,
    });
    for (const key of getProtectedKeys(value, properties)) {
      try {
        // Reading an accessor resolves it, which both triggers deprecation
        // warnings and defeats lazy globals. Its value is protected once
        // whoever owns it resolves it.
        const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
        if (descriptor && 'value' in descriptor) {
          protectProperties(descriptor.value, [], depth - 1);
        }
      } catch {
        // Inspecting exotic objects might fail, e.g. a proxy with a throwing trap.
        // Instead of failing the entire process, we will skip the property.
      }
    }
    return result;
  }
  return false;
}

/**
 * Whether the given value has properties that can be deleted (regardless of protection).
 *
 * @param value The given value.
 */
export function canDeleteProperties(value: unknown): value is object {
  if (value !== null) {
    const type = typeof value;
    return type === 'object' || type === 'function';
  }

  return false;
}

/**
 * Deletes the property of the given key from the given object.
 *
 * @param obj the given object.
 * @param key the given key.
 * @param mode there are two possible modes of deletion:
 *  - <b>soft</b>: doesn't delete the object, but instead wraps its getter/setter with a deprecation warning.
 *  - <b>on</b>: actually deletes the object (`delete`).
 *
 * @returns whether the deletion was successful or not.
 */
function deleteProperty(
  obj: object,
  key: string | symbol,
  mode: DeletionMode,
): boolean {
  const descriptor = Reflect.getOwnPropertyDescriptor(obj, key);
  if (!descriptor?.configurable) {
    return false;
  }

  if (mode === 'on') {
    return Reflect.deleteProperty(obj, key);
  }

  return Reflect.defineProperty(obj, key, {
    configurable: true,
    enumerable: descriptor.enumerable,
    get() {
      emitAccessWarning(obj, key);
      return descriptor.get ? descriptor.get.call(this) : descriptor.value;
    },
    set(value) {
      emitAccessWarning(obj, key);
      if (descriptor.set) {
        descriptor.set.call(this, value);
      } else if (descriptor.writable) {
        // `this` is a derived object when the write is inherited.
        Reflect.defineProperty(this, key, {
          configurable: true,
          enumerable: this === obj ? descriptor.enumerable : true,
          value,
          writable: true,
        });
      }
    },
  });
}

function getDeletionMode(): DeletionMode {
  return Reflect.get(globalThis, DELETION_MODE_SYMBOL) ?? 'off';
}

const warningCache = new WeakSet<object>();

function emitAccessWarning(obj: object, key: string | symbol): void {
  if (warningCache.has(obj)) {
    return;
  }
  const objName = obj?.constructor?.name ?? 'unknown';
  const propertyName = typeof key === 'symbol' ? key.description : key;

  process.emitWarning(
    `'${propertyName}' property was accessed on [${objName}] after it was soft deleted`,
    {
      code: 'JEST-01',
      detail: [
        'Jest deletes objects that were set on the global scope between test files to reduce memory leaks.',
        'Currently it only "soft" deletes them and emits this warning if those objects were accessed after their deletion.',
        'In future versions of Jest, this behavior will change to "on", which will likely fail tests.',
        'Set `testEnvironmentOptions.globalsCleanup` to "on" to delete them now and reduce memory usage,',
        'or to "off" to disable the cleanup and this warning.',
        'See https://jestjs.io/docs/configuration#testenvironmentoptions-object',
      ]
        .map(s => `  ${s}`)
        .join('\n'),
      type: 'DeprecationWarning',
    },
  );
  warningCache.add(obj);
}

function getProtectedKeys<T extends object>(
  value: T,
  properties: Array<keyof T> | undefined,
): Array<string | symbol | number> {
  if (properties === undefined) {
    return [];
  }
  const protectedKeys =
    properties.length > 0 ? properties : Reflect.ownKeys(value);
  return protectedKeys.filter(key => PROTECT_SYMBOL !== key);
}
