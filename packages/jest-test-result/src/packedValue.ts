/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {types} from 'node:util';

type NodeIndex = number;

type PackedProperty = [key: string, value: NodeIndex, enumerable: boolean];

type PackedNode =
  | ['value', string | number | boolean | null]
  | ['undefined', null]
  | ['number', string]
  | ['bigint', string]
  | ['array', Array<NodeIndex>]
  | ['map', Array<[NodeIndex, NodeIndex]>]
  | ['set', Array<NodeIndex>]
  | ['date', NodeIndex]
  | ['regexp', string, string]
  | ['bytes', string, string]
  | ['error', Array<PackedProperty>]
  | ['object', Array<PackedProperty>];

/** Every value refers to the others by index, and the root is the first one. */
export type PackedValue = Array<PackedNode>;

const MAX_REFERENCES = 100_000;
const MAX_BYTES = 100_000;
const TRUNCATED = '[Truncated]';
const NOT_COPIED = '[Could not be copied]';

// A subclass can define its own tag, but not change what this one returns.
const getTypedArrayName = (value: ArrayBufferView): string | undefined =>
  Reflect.get(
    Object.getPrototypeOf(Uint8Array.prototype),
    Symbol.toStringTag,
    value,
  );

const ERROR_PROPERTIES = ['stack', 'message', 'name', 'cause', 'errors'];

// Errors of a class without `extends`, thrown in a test file's realm, are neither
// native errors nor instances of this realm's `Error`.
const hasHiddenStack = (value: object): boolean =>
  'message' in value &&
  Object.hasOwn(value, 'stack') &&
  !Object.prototype.propertyIsEnumerable.call(value, 'stack');

const isErrorObject = (value: object): value is Error =>
  types.isNativeError(value) || value instanceof Error || hasHiddenStack(value);

function isErrorOrUnreadable(value: object): boolean {
  try {
    return isErrorObject(value);
  } catch {
    return true;
  }
}

function readProperty(object: object, key: string): unknown {
  try {
    return Reflect.get(object, key);
  } catch {
    return '[Getter threw an error]';
  }
}

function getErrorKeys(error: Error): Array<string> {
  const hiddenKeys = ERROR_PROPERTIES.filter(
    key =>
      key in error && !Object.prototype.propertyIsEnumerable.call(error, key),
  );

  return [...hiddenKeys, ...Object.keys(error)];
}

function describeFunction(value: object): string {
  const name = readProperty(value, 'name');
  return `[Function ${typeof name === 'string' && name ? name : 'anonymous'}]`;
}

function packNumber(value: number): PackedNode {
  if (Object.is(value, -0)) {
    return ['number', '-0'];
  }
  return Number.isFinite(value) ? ['value', value] : ['number', String(value)];
}

function packPrimitive(value: unknown): PackedNode {
  if (value === undefined) {
    return ['undefined', null];
  }
  if (typeof value === 'number') {
    return packNumber(value);
  }
  if (typeof value === 'bigint') {
    return ['bigint', String(value)];
  }
  if (typeof value === 'function') {
    return ['value', describeFunction(value)];
  }
  if (typeof value === 'symbol') {
    return ['value', String(value)];
  }
  return ['value', value as string | boolean | null];
}

function packBytes(value: ArrayBuffer | ArrayBufferView): PackedNode {
  if (value.byteLength > MAX_BYTES) {
    return ['value', TRUNCATED];
  }
  if (!ArrayBuffer.isView(value)) {
    return ['bytes', 'ArrayBuffer', Buffer.from(value).toString('base64')];
  }

  const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  const type = Buffer.isBuffer(value)
    ? 'Buffer'
    : (getTypedArrayName(value) ?? 'DataView');

  return ['bytes', type, bytes.toString('base64')];
}

class Packer {
  private readonly nodes: PackedValue = [];
  private readonly indexes = new Map<object, NodeIndex>();
  private readonly pendingErrors: Array<[NodeIndex, object]> = [];
  private readonly pendingObjects: Array<[NodeIndex, object]> = [];
  private referenceCount = 0;

  pack(root: unknown): PackedValue {
    this.reference(root);
    this.packPendingErrors();

    for (const [index, value] of this.pendingObjects) {
      this.packPending(index, value);
      this.packPendingErrors();
    }

    return this.nodes;
  }

  // Errors go first, so large values next to them cannot use up the limit.
  private packPendingErrors(): void {
    for (const [index, value] of this.pendingErrors) {
      this.packPending(index, value);
    }
    this.pendingErrors.length = 0;
  }

  private packPending(index: NodeIndex, value: object): void {
    try {
      this.nodes[index] = this.packObject(value);
    } catch {
      this.nodes[index] = ['value', NOT_COPIED];
    }
  }

  private reference(value: unknown): NodeIndex {
    this.referenceCount++;

    if (typeof value !== 'object' || value === null) {
      return this.nodes.push(packPrimitive(value)) - 1;
    }

    const existingIndex = this.indexes.get(value);
    if (existingIndex !== undefined) {
      return existingIndex;
    }

    // Replaced once the objects ahead of it are packed.
    const index = this.nodes.push(['undefined', null]) - 1;
    this.indexes.set(value, index);
    const pending = isErrorOrUnreadable(value)
      ? this.pendingErrors
      : this.pendingObjects;
    pending.push([index, value]);
    return index;
  }

  // The first item over the limit is replaced, and the ones after it are left out.
  private packItems<Item, Packed>(
    items: Iterable<Item>,
    packItem: (item: Item) => Packed,
    packTruncated: (item: Item) => Packed,
  ): Array<Packed> {
    const packed: Array<Packed> = [];

    for (const item of items) {
      if (this.referenceCount >= MAX_REFERENCES) {
        packed.push(packTruncated(item));
        break;
      }
      packed.push(packItem(item));
    }

    return packed;
  }

  private packValues(values: Iterable<unknown>): Array<NodeIndex> {
    return this.packItems(
      values,
      value => this.reference(value),
      () => this.reference(TRUNCATED),
    );
  }

  private packProperties(
    value: object,
    keys: Array<string>,
  ): Array<PackedProperty> {
    const packProperty = (key: string, property: unknown): PackedProperty => [
      key,
      this.reference(property),
      Object.prototype.propertyIsEnumerable.call(value, key),
    ];

    return this.packItems(
      keys,
      key => packProperty(key, readProperty(value, key)),
      key => packProperty(key, TRUNCATED),
    );
  }

  private packObject(value: object): PackedNode {
    // The iterators of the prototypes, because a test can replace its own.
    if (Array.isArray(value)) {
      return ['array', this.packValues(Array.prototype.values.call(value))];
    }
    if (types.isMap(value)) {
      return [
        'map',
        this.packItems(
          Map.prototype.entries.call(value),
          ([key, entry]): [NodeIndex, NodeIndex] => [
            this.reference(key),
            this.reference(entry),
          ],
          (): [NodeIndex, NodeIndex] => [
            this.reference(TRUNCATED),
            this.reference(TRUNCATED),
          ],
        ),
      ];
    }
    if (types.isSet(value)) {
      return ['set', this.packValues(Set.prototype.values.call(value))];
    }
    if (types.isDate(value)) {
      return ['date', this.reference(Date.prototype.getTime.call(value))];
    }
    if (types.isRegExp(value)) {
      return [
        'regexp',
        Reflect.get(RegExp.prototype, 'source', value),
        Reflect.get(RegExp.prototype, 'flags', value),
      ];
    }
    if (ArrayBuffer.isView(value) || types.isArrayBuffer(value)) {
      return packBytes(value);
    }

    return isErrorObject(value)
      ? ['error', this.packProperties(value, getErrorKeys(value))]
      : ['object', this.packProperties(value, Object.keys(value))];
  }
}

/**
 * Converts a value to one that survives JSON, including errors, cyclic
 * references and built-in objects such as `Map` and `Date`. Functions and symbols
 * become strings, class instances become plain objects, and symbol keys are left out.
 *
 * Never throws. Values that cannot be copied, and binary data over 100,000 bytes,
 * become a string that says so. Of more than 100,000 values, the rest is left out.
 */
export const packValue = (value: unknown): PackedValue =>
  new Packer().pack(value);

function unpackBytes(type: string, base64: string): unknown {
  const bytes = Buffer.from(base64, 'base64');
  if (type === 'Buffer') {
    return bytes;
  }

  const buffer = Uint8Array.from(bytes).buffer;
  if (type === 'ArrayBuffer') {
    return buffer;
  }

  const View = Reflect.get(globalThis, type) as Uint8ArrayConstructor;
  return new View(buffer);
}

function restore(node: PackedNode, nodes: PackedValue): unknown {
  switch (node[0]) {
    case 'value':
      return node[1];
    case 'undefined':
      return undefined;
    case 'number':
      return Number(node[1]);
    case 'bigint':
      return BigInt(node[1]);
    case 'array':
      // Adding items to an empty array would reserve memory for more of them.
      return Array.from({length: node[1].length});
    case 'map':
      return new Map();
    case 'set':
      return new Set();
    case 'date':
      return new Date(Number(nodes[node[1]][1]));
    case 'regexp':
      return new RegExp(node[1], node[2]);
    case 'bytes':
      return unpackBytes(node[1], node[2]);
    case 'error':
      // `serializeToJSON` reduces native errors to three properties, and would
      // drop `matcherResult` from the `--json` output.
      return Object.create(Error.prototype);
    case 'object':
      return {};
  }
}

function createUnpacked(node: PackedNode, nodes: PackedValue): unknown {
  try {
    return restore(node, nodes);
  } catch {
    return NOT_COPIED;
  }
}

function fillUnpacked(
  value: unknown,
  [type, content]: PackedNode,
  values: Array<unknown>,
): void {
  if (type === 'array') {
    for (const [position, item] of content.entries()) {
      (value as Array<unknown>)[position] = values[item];
    }
  } else if (type === 'map') {
    for (const [key, entry] of content) {
      (value as Map<unknown, unknown>).set(values[key], values[entry]);
    }
  } else if (type === 'set') {
    for (const item of content) {
      (value as Set<unknown>).add(values[item]);
    }
  } else if (type === 'error' || type === 'object') {
    for (const [key, property, enumerable] of content) {
      Object.defineProperty(value, key, {
        configurable: true,
        enumerable,
        value: values[property],
        writable: true,
      });
    }
  }
}

/** Restores a value from `packValue`. Errors are not native error objects. */
export function unpackValue(nodes: PackedValue): unknown {
  const values = nodes.map(node => createUnpacked(node, nodes));

  for (const [index, node] of nodes.entries()) {
    fillUnpacked(values[index], node, values);
  }

  return values[0];
}

/**
 * Copies a value to what a reporter receives from a worker. The copy holds no
 * reference to the realm of the original, such as that of a test file.
 */
export const copyAsUnpacked = <T>(value: T): T =>
  unpackValue(packValue(value)) as T;
