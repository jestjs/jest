/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

'use strict';

const {
  Array: NativeArray,
  ArrayBuffer: NativeArrayBuffer,
  Object: NativeObject,
} = globalThis;

beforeEach(() => {
  globalThis.Array = undefined;
  globalThis.ArrayBuffer = undefined;
  globalThis.Object = undefined;
});

afterEach(() => {
  globalThis.Array = NativeArray;
  globalThis.ArrayBuffer = NativeArrayBuffer;
  globalThis.Object = NativeObject;
});

it('compares values', () => {
  expect({list: [1, {a: 2}]}).toEqual({list: [1, {a: 2}]});
  expect(new Uint8Array([1])).not.toStrictEqual(new Uint8Array([2]));
});

it('formats a failure', () => {
  expect(() => expect({a: [1]}).toEqual({a: [2]})).toThrow('deep equality');
});

it('matches values with `expect.any` and a replaced constructor', () => {
  globalThis.Array = class Array extends NativeArray {};
  globalThis.Object = class Object extends NativeObject {};

  expect([1]).toEqual(expect.any(globalThis.Array));
  expect({a: 1}).toEqual(expect.any(globalThis.Object));
});
