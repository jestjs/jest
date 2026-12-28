/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {NewPlugin} from 'pretty-format';

const getPropertyKeys = (array: Array<unknown>): Array<string | symbol> => [
  ...Object.keys(array)
    .filter(key => !/^\d+$/.test(key))
    .sort(),
  ...Object.getOwnPropertySymbols(array).filter(
    symbol => Object.getOwnPropertyDescriptor(array, symbol)?.enumerable,
  ),
];

export const test: NewPlugin['test'] = value =>
  Array.isArray(value) && getPropertyKeys(value).length > 0;

export const serialize: NewPlugin['serialize'] = (
  array: Array<unknown>,
  config,
  indentation,
  depth,
  refs,
  printer,
) => {
  if (refs.includes(array)) {
    return '[Circular]';
  }
  const name = array.constructor?.name || 'Array';
  if (depth + 1 > config.maxDepth) {
    return `[${name}]`;
  }

  const indentationNext = indentation + config.indent;
  const print = (value: unknown) =>
    printer(value, config, indentationNext, depth + 1, [...refs, array]);
  const items = Array.from(array, (item, index) =>
    index in array ? print(item) : '',
  );
  const properties = getPropertyKeys(array).map(
    key => `${print(key)}: ${print(Reflect.get(array, key))}`,
  );
  const lines = [...items, ...properties].map(
    line => `${indentationNext}${line},\n`,
  );

  return `${name} [\n${lines.join('')}${indentation}]`;
};
