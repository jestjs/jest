/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/diff-sequences/__benchmarks__/test.mts
 */

/**
 * The times are reliable if the ranges are narrow. To get there, run it:
 *   - immediately after restart
 *   - with 100% battery charge
 *   - not connected to network
 */

import {type BenchNode, Suite} from 'bench-node';
import {diffLines as diffBaseline} from 'diff';
import diffImproved from '@jest/diff-sequences';
import {getMean} from '../../../benchmarks/getMean.mts';
import {reportResult} from '../../../benchmarks/reportResult.mts';

const measure = async ({fn, name}: {fn: () => void; name: string}) => {
  const suite = new Suite({reporter: false});
  suite.add(name, fn);

  const [result] = await suite.run();

  return result;
};

const testBaseline = (a: string, b: string) =>
  measure({
    fn() {
      diffBaseline(a, b);
    },
    name: 'baseline',
  });

const testImproved = (a: string, b: string) =>
  measure({
    fn() {
      // Split string arguments to make fair comparison with baseline.
      const aItems = a.split('\n');
      const bItems = b.split('\n');

      const isCommon = (aIndex: number, bIndex: number) =>
        aItems[aIndex] === bItems[bIndex];

      // This callback obviously does less than baseline `diff` package,
      // but avoiding double work and memory churn is the goal.
      // For example, `jest-diff` has had to split strings that `diff` joins.
      const foundSubsequence = () => {};

      diffImproved(aItems.length, bItems.length, isCommon, foundSubsequence);
    },
    name: 'improved',
  });

const writeHeading2 = () => {
  console.log('## Benchmark time for `diff-sequences` versus `diff`\n');
  console.log('A ratio less than 1.0 means `diff-sequences` is faster.');
};

const writeHeading3 = (n: number) => {
  console.log(`\n### n = ${n}\n`);
  console.log(
    '| name | % | ratio | improved | min..max | baseline | min..max |',
  );
  console.log('| :--- | ---: | :--- | :--- | :--- | :--- | :--- |');
};

const formatSeconds = (nanoseconds: number) =>
  (nanoseconds / 1e9).toExponential(4);

const formatResult = ({histogram, opsSec}: BenchNode.BenchmarkResult) =>
  `${(1 / opsSec!).toExponential(4)} | ${formatSeconds(histogram.min)}..${formatSeconds(histogram.max)}`;

const writeRow = (
  n: number,
  name: string,
  percent: number,
  statsImproved: BenchNode.BenchmarkResult,
  statsBaseline: BenchNode.BenchmarkResult,
) => {
  const ratio = statsBaseline.opsSec! / statsImproved.opsSec!;

  console.log(
    `| ${name} | ${percent}% | ${ratio.toFixed(
      4,
    )} | ${formatResult(statsImproved)} | ${formatResult(statsBaseline)} |`,
  );
  reportResult({
    name: `${name} ${percent}% of ${n} items`,
    unit: 'µs',
    value: getMean(statsImproved) / 1e3,
  });
};

const testDeleteInsert = async (
  n: number,
  tenths: number,
  more: string,
  less: string,
) => {
  // For improved `diff-sequences` package, delete is often slower than insert.
  const statsDeleteImproved = await testImproved(more, less);
  const statsDeleteBaseline = await testBaseline(more, less);
  writeRow(n, 'delete', tenths * 10, statsDeleteImproved, statsDeleteBaseline);

  const statsInsertBaseline = await testBaseline(less, more);
  const statsInsertImproved = await testImproved(less, more);
  writeRow(n, 'insert', tenths * 10, statsInsertImproved, statsInsertBaseline);
};

const testChange = async (
  n: number,
  tenths: number,
  expected: string,
  received: string,
) => {
  const statsImproved = await testImproved(expected, received);
  const statsBaseline = await testBaseline(expected, received);
  writeRow(n, 'change', tenths * 10, statsImproved, statsBaseline);
};

const getItems = (n: number, callback: (index: number) => string | false) => {
  const items: Array<string> = [];

  for (let i = 0; i !== n; i += 1) {
    const item = callback(i);
    if (typeof item === 'string') {
      items.push(item);
    }
  }

  return items.join('\n');
};

// Few distinct items, like the characters of a text.
const testRepeat = async (n: number) => {
  const expected = getItems(n, i => String((i * i) % 7));
  const received = getItems(n, i => String((i * i * i) % 11));
  const statsImproved = await testImproved(expected, received);
  const statsBaseline = await testBaseline(expected, received);
  writeRow(n, 'repeat', 100, statsImproved, statsBaseline);
};

// Simulate change of property name which is usually not same line.
// Expected: 0 1 2 3 4 5 6 7 8 9 and so on
// Received: 1 2 3 4 x0 5 6 7 8 9 and so on
const change2 = (i: number) => {
  const j = i % 10;
  return j === 4 ? `x${i - 4}` : String(j < 4 ? i + 1 : i);
};

const testLength = async (n: number) => {
  writeHeading3(n);

  const all = getItems(n, String);

  for (const tenth of [2, 4, 8]) {
    await testDeleteInsert(
      n,
      tenth,
      all,
      getItems(n, i => i % 10 >= tenth && String(i)),
    );
  }
  await testChange(
    n,
    1,
    all,
    getItems(n, i => (i % 10 === 0 ? `x${i}` : String(i))),
  );
  await testChange(n, 2, all, getItems(n, change2));
  await testChange(
    n,
    5,
    all,
    getItems(n, i => (i % 2 === 0 ? `x${i}` : String(i))),
  );
  await testChange(
    n,
    10,
    all,
    getItems(n, i => `x${i}`),
  ); // simulate TDD
  await testRepeat(n);
};

writeHeading2();

await testLength(20);
await testLength(200);
await testLength(2000);
