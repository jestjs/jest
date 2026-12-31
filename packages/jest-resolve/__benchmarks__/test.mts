/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what the default resolver costs per resolution once the fs cache
 * is warm, by resolving every package in the repo's node_modules from the
 * repo root, alternating cjs/esm conditions like a real run does.
 *
 * The raw `ResolverFactory` number is the floor: the gap between it and
 * `Resolver.findNodeModule` is jest-resolve's own overhead. A
 * `ResolverFactory` construction (`new` or `cloneWithOptions`) is a ~5µs
 * NAPI call - several warm resolutions' worth - so anything that puts one
 * back on the per-resolution path shows up here immediately.
 *
 * Run with:
 *   node --allow-natives-syntax packages/jest-resolve/__benchmarks__/test.mts
 * (requires `yarn build:js`)
 */

import * as path from 'node:path';
import {type BenchNode, Suite} from 'bench-node';
import fs from 'graceful-fs';
import {ResolverFactory} from 'unrs-resolver';
import Resolver from 'jest-resolve';
import {getMean} from '../../../benchmarks/getMean.mts';
import {reportResult} from '../../../benchmarks/reportResult.mts';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const nodeModules = path.join(repoRoot, 'node_modules');

const specifiers: Array<string> = [];
for (const entry of fs.readdirSync(nodeModules)) {
  if (entry.startsWith('.')) continue;
  if (entry.startsWith('@')) {
    const scopedEntries = fs.readdirSync(path.join(nodeModules, entry));
    for (const scoped of scopedEntries) {
      specifiers.push(`${entry}/${scoped}`);
    }
  } else {
    specifiers.push(entry);
  }
}

const extensions = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts'];
const cjsConditions = ['require', 'node', 'default'];
const esmConditions = ['import', 'module-sync', 'default'];

function resolveAllViaFindNodeModule() {
  let resolved = 0;
  for (const [i, specifier] of specifiers.entries()) {
    const result = Resolver.findNodeModule(specifier, {
      basedir: repoRoot,
      conditions: i % 2 === 0 ? cjsConditions : esmConditions,
      extensions,
      moduleDirectory: ['node_modules'],
    });
    if (result) resolved++;
  }
  return resolved;
}

const cjsFactory = new ResolverFactory({
  conditionNames: cjsConditions,
  extensions,
  modules: ['node_modules'],
});
const esmFactory = cjsFactory.cloneWithOptions({
  conditionNames: esmConditions,
  extensions,
  modules: ['node_modules'],
});

function resolveAllViaRawFactory() {
  let resolved = 0;
  for (const [i, specifier] of specifiers.entries()) {
    const factory = i % 2 === 0 ? cjsFactory : esmFactory;
    if (factory.sync(repoRoot, specifier).path) resolved++;
  }
  return resolved;
}

function report(results: Array<BenchNode.BenchmarkResult>) {
  for (const result of results) {
    const {histogram, name, opsSec} = result;
    const nsPerRound = 1e9 / opsSec!;
    const [mean, min, max] = [nsPerRound, histogram.min, histogram.max].map(
      ns => (ns / specifiers.length).toFixed(0),
    );
    console.log(
      `${name.padEnd(28)} ${(nsPerRound / 1e6).toFixed(2).padStart(8)} ms/round ${mean.padStart(6)} ns/resolution (${min}..${max})`,
    );
    reportResult({
      name: `${name}: per resolution`,
      unit: 'ns',
      value: getMean(result) / specifiers.length,
    });
  }
}

console.log(
  `${specifiers.length} specifiers, resolved by findNodeModule: ${resolveAllViaFindNodeModule()}, by the raw factory: ${resolveAllViaRawFactory()}\n`,
);

const suite = new Suite({reporter: report});
suite.add('Resolver.findNodeModule', {maxTime: 2}, () => {
  resolveAllViaFindNodeModule();
});
suite.add('raw ResolverFactory (floor)', {maxTime: 2}, () => {
  resolveAllViaRawFactory();
});
await suite.run();
