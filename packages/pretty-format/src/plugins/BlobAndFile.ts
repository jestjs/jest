/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {printObjectProperties} from '../collections';
import type {Config, NewPlugin, Printer, Refs} from '../types';

const toString = Object.prototype.toString;

const isFile = (val: unknown) => toString.call(val) === '[object File]';
const isBlob = (val: unknown) => toString.call(val) === '[object Blob]';

// The getters throw on objects that only inherit from the prototype,
// for example `Object.create(File.prototype)`.
const hasReadableState = (val: any) => {
  try {
    return (
      typeof val.size === 'number' &&
      typeof val.type === 'string' &&
      (!isFile(val) || typeof val.name === 'string')
    );
  } catch {
    return false;
  }
};

const getName = (val: any): string =>
  (typeof val.constructor === 'function' && val.constructor.name) ||
  (isFile(val) ? 'File' : 'Blob');

export const test: NewPlugin['test'] = (val: any) =>
  (isFile(val) || isBlob(val)) && hasReadableState(val);

export const serialize: NewPlugin['serialize'] = (
  val: any,
  config: Config,
  indentation: string,
  depth: number,
  refs: Refs,
  printer: Printer,
) => {
  if (refs.includes(val)) {
    return '[Circular]';
  }

  const name = getName(val);
  if (++depth > config.maxDepth) {
    return `[${name}]`;
  }

  const properties = {
    ...(isFile(val) && {name: val.name}),
    size: val.size,
    type: val.type,
    // Without symbols, since Node keeps its internal state there, such as the
    // time when a file was created.
    ...Object.fromEntries(Object.entries(val)),
  };

  return `${name} {${printObjectProperties(
    properties,
    config,
    indentation,
    depth,
    [...refs, val],
    printer,
  )}}`;
};

const plugin: NewPlugin = {serialize, test};

export default plugin;
