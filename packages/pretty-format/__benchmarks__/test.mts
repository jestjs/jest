/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/pretty-format/__benchmarks__/test.mts
 */

import * as util from 'node:util';
import {Suite, chartReport} from 'bench-node';
import * as React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {
  type PrettyFormatOptions,
  plugins,
  format as prettyFormat,
} from 'pretty-format';
import {getMean} from '../../../benchmarks/getMean.mts';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import worldGeoJson from './world.geo.json' with {type: 'json'};

const {ReactTestComponent} = plugins;

function canStringify(value: unknown) {
  try {
    JSON.stringify(value);
    return true;
  } catch {
    return false;
  }
}

const suites: Array<{name: string; suite: Suite}> = [];

function test(
  name: string,
  value: unknown,
  prettyFormatOptions?: PrettyFormatOptions,
) {
  const suite = new Suite({
    reporter: chartReport,
    reporterOptions: {labelWidth: 16, printHeader: false},
  });

  suite.add('prettyFormat()', () => {
    prettyFormat(value, prettyFormatOptions);
  });
  suite.add('util.inspect()', () => {
    util.inspect(value, {
      depth: null,
      maxArrayLength: null,
      showHidden: true,
    });
  });
  if (canStringify(value)) {
    suite.add('JSON.stringify()', () => {
      JSON.stringify(value, null, '  ');
    });
  }

  suites.push({name, suite});
}

function returnArguments(..._args: Array<unknown>) {
  // eslint-disable-next-line prefer-rest-params
  return arguments;
}

test('empty arguments', returnArguments());
test('arguments', returnArguments(1, 2, 3));
test('an empty array', []);
test('an array with items', [1, 2, 3]);
test('a typed array', new Uint32Array(3));
test('an array buffer', new ArrayBuffer(3));
test('a nested array', [[1, 2, 3]]);
test('true', true);
test('false', false);
test('an error', new Error());
test('a typed error with a message', new TypeError('message'));
/* eslint-disable no-new-func */
test('a function constructor', new Function());
/* eslint-enable no-new-func */
test('an anonymous function', () => {});
function named() {}
test('a named function', named);
test('Infinity', Infinity);
test('-Infinity', -Infinity);
test('an empty map', new Map());
const mapWithValues = new Map();
const mapWithNonStringKeys = new Map();
mapWithValues.set('prop1', 'value1');
mapWithValues.set('prop2', 'value2');
mapWithNonStringKeys.set({prop: 'value'}, {prop: 'value'});
test('a map with values', mapWithValues);
test('a map with non-string keys', mapWithNonStringKeys);
test('NaN', NaN);
test('null', null);
test('a number', 123);
test('a date', new Date(10e11));
test('an empty object', {});
test('an object with properties', {prop1: 'value1', prop2: 'value2'});
const objectWithPropsAndSymbols = {
  prop: 'value1',
  [Symbol('symbol1')]: 'value2',
  [Symbol('symbol2')]: 'value3',
};
test('an object with properties and symbols', objectWithPropsAndSymbols);
test('an object with sorted properties', {a: 2, b: 1});
// eslint-disable-next-line prefer-regex-literals
test('regular expressions from constructors', new RegExp('regexp'));
test('regular expressions from literals', /regexp/gi);
test('an empty set', new Set());
const setWithValues = new Set(['value1', 'value2']);
test('a set with values', setWithValues);
test('a string', 'string');
test('a symbol', Symbol('symbol'));
test('undefined', undefined);
test('a WeakMap', new WeakMap());
test('a WeakSet', new WeakSet());
test('deeply nested objects', {prop: {prop: {prop: 'value'}}});
const circularReferences: Record<string, unknown> = {};
circularReferences.prop = circularReferences;
test('circular references', circularReferences);
const parallelReferencesInner = {};
const parallelReferences = {
  prop1: parallelReferencesInner,
  prop2: parallelReferencesInner,
};
test('parallel references', parallelReferences);
test('able to customize indent', {prop: 'value'});
const bigObj: Record<number, number> = {};
for (let i = 0; i < 50; i++) {
  bigObj[i] = i;
}
test('big object', bigObj);
test('big object with all plugins', bigObj, {
  plugins: Object.values(plugins),
});

const element = React.createElement(
  'div',
  {onClick: () => {}, prop: {a: 1, b: 2}},
  React.createElement('div', {prop: {a: 1, b: 2}}),
  React.createElement('div'),
  React.createElement(
    'div',
    {prop: {a: 1, b: 2}},
    React.createElement('div', null, React.createElement('div')),
  ),
);

test('react', ReactTestRenderer.create(element).toJSON(), {
  plugins: [ReactTestComponent],
});

const smallObjects = Array.from({length: 3000}, (_, id) => ({
  id,
  name: `user ${id}`,
}));
test('3000 small objects with all plugins', smallObjects, {
  plugins: Object.values(plugins),
});
test(
  '3000 small objects without a prototype with all plugins',
  smallObjects.map(object => Object.assign(Object.create(null), object)),
  {plugins: Object.values(plugins)},
);

test('massive', worldGeoJson);
test('massive with all plugins', worldGeoJson, {
  plugins: Object.values(plugins),
});

for (const {name, suite} of suites) {
  console.log(`${name}: `);
  const [prettyFormatResult] = await suite.run();
  console.log();
  reportResult({
    name,
    unit: 'µs',
    value: getMean(prettyFormatResult) / 1e3,
  });
}
