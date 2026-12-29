/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as fc from 'fast-check';
import prettyFormat, {type NewPlugin, plugins} from '../';

fc.configureGlobal({seed: jest.getSeed()});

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

it('prints values the same with and without the built-in plugins', () => {
  fc.assert(
    fc.property(anything(), val => {
      expect(prettyFormat(val, {plugins: builtInPlugins})).toBe(
        prettyFormat(val),
      );
    }),
  );
});

it('uses a custom plugin for keys and primitives at any position among the built-in plugins', () => {
  fc.assert(
    fc.property(
      fc.string(),
      primitive(),
      fc.nat({max: builtInPlugins.length}),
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
    ),
  );
});
