/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import {
  type Module,
  SourceTextModule,
  SyntheticModule,
  createContext,
} from 'node:vm';
import {testWithSyncEsm} from '@jest/test-utils';
import {EsmGraphTimer} from '../EsmGraphTimer';
import {ImportTimer} from '../ImportTimer';

type LinkableModule = Module & {
  instantiate: () => void;
  linkRequests: (modules: Array<Module>) => void;
};

const toPath = (name: string) => path.resolve(`/${name}`);

// The first module is the root. Modules without a body take `MODULE_TIME`.
const MODULE_TIME = 10;
function createGraph(
  imports: Record<string, Array<string>>,
  bodies: Record<string, string> = {},
) {
  const order: Array<string> = [];
  const context = createContext({
    run(name: string) {
      order.push(name);
      const end = performance.now() + MODULE_TIME;
      while (performance.now() <= end);
    },
  });
  const graph = new Map(
    Object.entries(imports).map(([name, deps]) => [
      name,
      {
        deps,
        module: new SourceTextModule(
          `${deps.map(dep => `import '${dep}';`).join('')}
          ${bodies[name] ?? `run('${name}')`};`,
          {context, identifier: name},
        ) as unknown as LinkableModule,
      },
    ]),
  );
  for (const {deps, module} of graph.values()) {
    module.linkRequests(deps.map(dep => graph.get(dep)!.module));
  }
  const [rootKey] = graph.keys();
  const root = graph.get(rootKey)!.module;
  root.instantiate();
  return {graph, order, root, rootKey};
}

function measure({graph, root, rootKey}: ReturnType<typeof createGraph>) {
  const importTimer = new ImportTimer();
  const graphTimer = new EsmGraphTimer(importTimer, rootKey, toPath(rootKey));
  for (const name of graph.keys()) {
    graphTimer.startEsmStep(name, toPath(name));
  }
  graphTimer.endStep();
  graphTimer.evaluateImports(graph);
  root.evaluate().catch(() => {});
  graphTimer.end(root.status === 'evaluated' ? 1 : 0);
  const durations = importTimer.getDurations();
  return Object.fromEntries(
    graph.keys().map(name => [name, durations[toPath(name)]]),
  );
}

describe('EsmGraphTimer', () => {
  const graphs: Array<[string, Record<string, Array<string>>, string]> = [
    ['a chain', {a: ['b'], b: ['c'], c: []}, 'c b a'],
    [
      'a shared import',
      {a: ['b', 'c'], b: ['d'], c: ['d', 'e'], d: [], e: []},
      'd b e c a',
    ],
    ['a module that imports itself', {a: ['b'], b: ['b']}, 'b a'],
    ['a cycle with the root', {a: ['b', 'c'], b: ['a'], c: []}, 'b c a'],
    [
      'imports before, in, and after a cycle',
      {
        a: ['b', 'h'],
        b: ['c', 'd', 'g'],
        c: [],
        d: ['e', 'b'],
        e: [],
        g: [],
        h: [],
      },
      'c e d g b h a',
    ],
    [
      'a cycle that is found through a module that is already visited',
      {a: ['b'], b: ['c', 'e'], c: ['d'], d: ['b'], e: ['d', 'f'], f: []},
      'd c f e b a',
    ],
    [
      'a cycle in a cycle',
      {a: ['b'], b: ['c', 'f'], c: ['d'], d: ['c', 'e'], e: ['b'], f: []},
      'e d c f b a',
    ],
  ];
  for (const [name, imports, expected] of graphs) {
    testWithSyncEsm(`keeps the order of ${name}`, () => {
      const unmeasured = createGraph(imports);
      unmeasured.root.evaluate().catch(() => {});
      const measured = createGraph(imports);
      const durations = measure(measured);

      expect(unmeasured.order.join(' ')).toBe(expected);
      expect(measured.order.join(' ')).toBe(expected);
      for (const duration of Object.values(durations)) {
        expect(duration.count).toBe(1);
      }
    });
  }

  testWithSyncEsm('counts a shared import for the first importer', () => {
    const {a, b, c, d} = measure(
      createGraph({a: ['b', 'c'], b: ['d'], c: ['d'], d: []}),
    );

    for (const {selfTime} of [a, b, c, d]) {
      expect(selfTime).toBeGreaterThanOrEqual(MODULE_TIME - 1);
    }
    expect(d.totalTime).toBe(d.selfTime);
    expect(b.totalTime).toBeCloseTo(b.selfTime + d.totalTime);
    expect(c.totalTime).toBe(c.selfTime);
    expect(a.totalTime).toBeCloseTo(a.selfTime + b.totalTime + c.totalTime);
  });

  testWithSyncEsm('counts a cycle for its first module', () => {
    const {a, b, c, d} = measure(
      createGraph({a: ['b'], b: ['d', 'c'], c: ['b'], d: []}),
    );

    expect(d.selfTime).toBeGreaterThanOrEqual(MODULE_TIME - 1);
    expect(b.selfTime).toBeGreaterThanOrEqual(2 * MODULE_TIME - 1);
    expect(b.totalTime).toBeCloseTo(b.selfTime + c.totalTime + d.totalTime);
    expect(a.totalTime).toBeCloseTo(a.selfTime + b.totalTime);
  });

  testWithSyncEsm('stops at a module that throws', () => {
    const imports = {a: ['b', 'c', 'd'], b: [], c: [], d: []};
    const graph = createGraph(imports, {c: "throw new Error('failed')"});

    const {a, b, c, d} = measure(graph);

    expect(graph.order).toEqual(['b']);
    expect(graph.root.status).toBe('errored');
    expect(graph.root.error).toBe(graph.graph.get('c')!.module.error);
    expect(a.count).toBe(0);
    expect(b.count).toBe(1);
    expect([c, d]).toEqual([undefined, undefined]);
  });

  testWithSyncEsm('counts unlisted imports for their importer', () => {
    const importTimer = new ImportTimer();
    const {graph, root} = createGraph({a: ['b'], b: ['c'], c: []});
    const graphTimer = new EsmGraphTimer(importTimer, 'a', toPath('a'));
    graphTimer.startEsmStep('b', toPath('b'));
    graphTimer.startEsmStep('c', 'node:fs');
    graphTimer.endStep();
    graphTimer.evaluateImports(graph);
    root.evaluate().catch(() => {});
    graphTimer.end(1);

    const durations = importTimer.getDurations();
    const a = durations[toPath('a')];
    const b = durations[toPath('b')];
    expect(Object.keys(durations)).toHaveLength(2);
    expect(b.selfTime).toBe(b.totalTime);
    expect(b.selfTime).toBeGreaterThanOrEqual(2 * MODULE_TIME - 1);
    expect(a.totalTime).toBeCloseTo(a.selfTime + b.totalTime);
  });

  testWithSyncEsm('counts a mock of the root for the root', () => {
    const importTimer = new ImportTimer();
    const module = new SyntheticModule(['default'], () => {}, {
      context: createContext({}),
      identifier: 'mock',
    });
    const {graph, root} = createGraph({a: []});
    const graphTimer = new EsmGraphTimer(importTimer, 'a', toPath('a'));
    graphTimer.startStep('mock');
    const end = performance.now() + MODULE_TIME;
    while (performance.now() <= end);
    graphTimer.endStep();
    graphTimer.evaluateImports(
      new Map([
        ['a', {deps: ['mock'], module: graph.get('a')!.module}],
        ['mock', {module}],
      ]),
    );
    root.evaluate().catch(() => {});
    graphTimer.end(1);

    const {selfTime, totalTime} = importTimer.getDurations()[toPath('a')];
    expect(selfTime).toBeCloseTo(totalTime);
    expect(selfTime).toBeGreaterThanOrEqual(2 * MODULE_TIME - 1);
  });

  testWithSyncEsm('adds to the time of a listed CommonJS module', () => {
    const importTimer = new ImportTimer();
    const {graph, root} = createGraph({a: ['b'], b: []});
    const graphTimer = new EsmGraphTimer(importTimer, 'a', toPath('a'));
    graphTimer.startStep('b', toPath('b'));
    importTimer.time(toPath('b'), () => {});
    graphTimer.endStep();
    graphTimer.evaluateImports(graph);
    root.evaluate().catch(() => {});
    graphTimer.end(1);

    const b = importTimer.getDurations()[toPath('b')];
    expect(b.count).toBe(1);
    expect(b.selfTime).toBeGreaterThanOrEqual(MODULE_TIME - 1);
    expect(b.totalTime).toBeCloseTo(b.selfTime);
  });
});
