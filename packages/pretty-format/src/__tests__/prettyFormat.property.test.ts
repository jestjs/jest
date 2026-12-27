/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {fc, it} from '@fast-check/jest';
import prettyFormat, {type NewPlugin, plugins} from '../';

const builtInPlugins = Object.values(plugins);

const anything = () =>
  fc.anything({
    key: fc.oneof(fc.string(), fc.constantFrom('k1', 'k2')),
    maxDepth: 3,
    withBigInt: true,
    withBoxedValues: true,
    withDate: true,
    withMap: true,
    withNullPrototype: true,
    withSet: true,
    withTypedArray: true,
  });

const printPrimitive = (val: unknown) => `<${typeof val} ${String(val)}>`;
const primitivePlugin: NewPlugin = {
  serialize: printPrimitive,
  test: val => val === null || typeof val !== 'object',
};

const primitive = () =>
  fc.oneof(
    fc.string(),
    fc.double(),
    fc.boolean(),
    fc.bigInt(),
    fc.constantFrom(null, undefined, Symbol('symbol')),
  );

it.prop([anything()])(
  'prints values the same with and without the built-in plugins',
  val => {
    expect(prettyFormat(val, {plugins: builtInPlugins})).toBe(
      prettyFormat(val),
    );
  },
);

it.prop([fc.string(), primitive(), fc.nat({max: builtInPlugins.length})])(
  'uses a custom plugin for keys and primitives at any position among the built-in plugins',
  (key, val, index) => {
    const options = {
      min: true,
      plugins: builtInPlugins.toSpliced(index, 0, primitivePlugin),
    };
    expect(prettyFormat(val, options)).toBe(printPrimitive(val));
    expect(prettyFormat({[key]: val}, options)).toBe(
      `{${printPrimitive(key)}: ${printPrimitive(val)}}`,
    );
  },
);
