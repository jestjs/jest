/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {runInNewContext} from 'node:vm';
import copyPlainValues from '../copyPlainValues';

test('copies nested arrays and plain objects', () => {
  const config = {
    projects: [{roots: ['a']}],
    transform: {'\\.js$': ['babel-jest', {presets: []}]},
  };

  const copy = copyPlainValues(config);

  expect(copy).toEqual(config);
  expect(copy).not.toBe(config);
  expect(copy.projects).not.toBe(config.projects);
  expect(copy.projects[0].roots).not.toBe(config.projects[0].roots);
  expect(copy.transform['\\.js$'][1]).not.toBe(config.transform['\\.js$'][1]);
});

test('copies an object of another realm', () => {
  const config = runInNewContext('({roots: ["a"]})');

  const copy = copyPlainValues(config);

  expect(copy.roots).not.toBe(config.roots);
  expect([...copy.roots]).toEqual(['a']);
});

test('copies an object without a prototype', () => {
  const config: {roots: Array<string>} = Object.assign(Object.create(null), {
    roots: ['a'],
  });

  const copy = copyPlainValues(config);

  expect(copy.roots).not.toBe(config.roots);
  expect(copy.roots).toEqual(['a']);
});

test.each([
  ['a class instance', new (class Logger {})()],
  ['a function', () => {}],
  ['a RegExp', /a/],
  ['a Date', new Date()],
  ['a URL', new URL('file:///a')],
  ['a Map', new Map()],
  ['a Set', new Set()],
])('keeps %s as it is', (_, value) => {
  const copy = copyPlainValues({list: [value], value});

  expect(copy.value).toBe(value);
  expect(copy.list[0]).toBe(value);
});

test('keeps the shape of a cycle', () => {
  const config: Record<string, unknown> = {};
  const list: Array<unknown> = [config];
  config.self = config;
  config.list = list;
  list.push(list);

  const copy = copyPlainValues(config);
  const copiedList = copy.list as Array<unknown>;

  expect(copy).not.toBe(config);
  expect(copy.self).toBe(copy);
  expect(copiedList).not.toBe(list);
  expect(copiedList[0]).toBe(copy);
  expect(copiedList[1]).toBe(copiedList);
});
