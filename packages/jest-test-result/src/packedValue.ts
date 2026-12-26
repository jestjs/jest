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

const ERROR_PROPERTIES = ['stack', 'message', 'name', 'cause', 'errors'];

// Errors of a class without `extends`, thrown in a test file's realm, are neither
// native errors nor instances of this realm's `Error`.
const hasHiddenStack = (value: object): boolean =>
  'message' in value &&
  Object.hasOwn(value, 'stack') &&
  !Object.prototype.propertyIsEnumerable.call(value, 'stack');

const isErrorObject = (value: object): value is Error =>
  types.isNativeError(value) || value instanceof Error || hasHiddenStack(value);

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
    return ['value', `[Function ${value.name || 'anonymous'}]`];
  }
  if (typeof value === 'symbol') {
    return ['value', String(value)];
  }
  return ['value', value as string | boolean | null];
}

function packBytes(value: ArrayBuffer | ArrayBufferView): PackedNode {
  if (!ArrayBuffer.isView(value)) {
    return ['bytes', 'ArrayBuffer', Buffer.from(value).toString('base64')];
  }

  const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  const type = Buffer.isBuffer(value)
    ? 'Buffer'
    : Object.prototype.toString.call(value).slice(8, -1);

  return ['bytes', type, bytes.toString('base64')];
}

function packObject(
  value: object,
  reference: (value: unknown) => NodeIndex,
): PackedNode {
  if (Array.isArray(value)) {
    return ['array', Array.from(value, reference)];
  }
  if (types.isMap(value)) {
    return [
      'map',
      Array.from(value, ([key, entry]): [NodeIndex, NodeIndex] => [
        reference(key),
        reference(entry),
      ]),
    ];
  }
  if (types.isSet(value)) {
    return ['set', Array.from(value, reference)];
  }
  if (types.isDate(value)) {
    return ['date', reference(Date.prototype.getTime.call(value))];
  }
  if (types.isRegExp(value)) {
    return ['regexp', value.source, value.flags];
  }
  if (ArrayBuffer.isView(value) || types.isArrayBuffer(value)) {
    return packBytes(value);
  }

  const isError = isErrorObject(value);
  const keys = isError ? getErrorKeys(value) : Object.keys(value);

  return [
    isError ? 'error' : 'object',
    keys.map((key): PackedProperty => [
      key,
      reference(readProperty(value, key)),
      Object.prototype.propertyIsEnumerable.call(value, key),
    ]),
  ];
}

/**
 * Converts a value to one that survives JSON, including errors, cyclic
 * references and built-in objects such as `Map` and `Date`. Functions and symbols
 * become strings, class instances become plain objects, and symbol keys are left out.
 */
export function packValue(root: unknown): PackedValue {
  const nodes: PackedValue = [];
  const indexes = new Map<object, NodeIndex>();
  const pending: Array<[NodeIndex, object]> = [];

  const reference = (value: unknown): NodeIndex => {
    if (typeof value !== 'object' || value === null) {
      return nodes.push(packPrimitive(value)) - 1;
    }

    const existingIndex = indexes.get(value);
    if (existingIndex !== undefined) {
      return existingIndex;
    }

    // Replaced once the objects ahead of it are packed.
    const index = nodes.push(['undefined', null]) - 1;
    indexes.set(value, index);
    pending.push([index, value]);
    return index;
  };

  reference(root);

  for (const [index, value] of pending) {
    nodes[index] = packObject(value, reference);
  }

  return nodes;
}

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

function createUnpacked(node: PackedNode, nodes: PackedValue): unknown {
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
      return [];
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

function fillUnpacked(
  value: unknown,
  [type, content]: PackedNode,
  values: Array<unknown>,
): void {
  if (type === 'array') {
    for (const item of content) {
      (value as Array<unknown>).push(values[item]);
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
