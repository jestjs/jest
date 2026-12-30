/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {getType} from '@jest/get-type';
import getArrayPropertyKeys from './getArrayPropertyKeys';

const supportTypes = new Set(['map', 'array', 'object']);

type ReplaceableForEachCallBack = (
  value: unknown,
  key: unknown,
  object: unknown,
) => void;

/* eslint-disable @typescript-eslint/explicit-module-boundary-types */
export default class Replaceable {
  object: any;
  type: string;

  constructor(object: any) {
    this.object = object;
    this.type = getType(object);
    if (!supportTypes.has(this.type)) {
      throw new Error(`Type ${this.type} is not support in Replaceable!`);
    }
  }

  static isReplaceable(obj1: unknown, obj2: unknown): boolean {
    const obj1Type = getType(obj1);
    const obj2Type = getType(obj2);
    return obj1Type === obj2Type && supportTypes.has(obj1Type);
  }

  forEach(cb: ReplaceableForEachCallBack): void {
    if (this.type === 'object') {
      const enumerableSymbols = Object.getOwnPropertySymbols(
        this.object,
      ).filter(symbol =>
        Object.prototype.propertyIsEnumerable.call(this.object, symbol),
      );
      for (const key of [...Object.keys(this.object), ...enumerableSymbols]) {
        cb(this.object[key], key, this.object);
      }
    } else {
      // eslint-disable-next-line unicorn/no-for-each
      this.object.forEach(cb);
      if (this.type === 'array') {
        for (const key of getArrayPropertyKeys(this.object)) {
          cb(this.object[key], key, this.object);
        }
      }
    }
  }

  get(key: any): any {
    if (this.type === 'map') {
      return this.object.get(key);
    }
    return this.object[key];
  }

  set(key: any, value: any): void {
    if (this.type === 'map') {
      this.object.set(key, value);
    } else {
      this.object[key] = value;
    }
  }
}
/* eslint-enable */
