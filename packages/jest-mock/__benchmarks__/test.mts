/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures creating and calling mocks, spying on methods, and automocking.
 *
 * `generateFromMetadata` compiles a wrapper for each named function, and V8
 * caches it by source text. With new names, V8 must compile the wrappers of the
 * exports, as in the first automock of a module in a worker process. Methods
 * keep their names, so their wrappers always come from the cache. With repeated
 * names, all wrappers do.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-mock/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import {Suite} from 'bench-node';
import {makeGlobalConfig, makeProjectConfig} from '@jest/test-utils';
import {TestEnvironment} from 'jest-environment-node';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const CALL_COUNT = 1000;

// `ModuleMocker` reads built-ins from the global of the test environment, which
// is slower than reading them from the global of this process.
const environment = new TestEnvironment(
  {globalConfig: makeGlobalConfig(), projectConfig: makeProjectConfig()},
  {console, docblockPragmas: {}, testPath: import.meta.filename},
);
const moduleMocker = environment.moduleMocker!;
const suite = new Suite({reporter: createTableReporter('µs')});

suite.add('create a mock', () => {
  assert.ok(moduleMocker.isMockFunction(moduleMocker.fn()));
});
suite.add('create a mock with an implementation', () => {
  const implementation = () => 1;
  const mock = moduleMocker.fn(implementation);
  assert.strictEqual(mock.getMockImplementation(), implementation);
});

{
  const mock = moduleMocker.fn();
  suite.add(`${CALL_COUNT} calls`, () => {
    for (let i = 0; i < CALL_COUNT; i++) {
      mock(i);
    }
    assert.strictEqual(mock.mock.calls.length, CALL_COUNT);
    mock.mockClear();
  });
}

{
  const mock = moduleMocker.fn((value: number) => value);
  suite.add(`${CALL_COUNT} calls with an implementation`, () => {
    for (let i = 0; i < CALL_COUNT; i++) {
      mock(i);
    }
    assert.strictEqual(mock.mock.results.length, CALL_COUNT);
    assert.strictEqual(mock.mock.results.at(-1)!.value, CALL_COUNT - 1);
    mock.mockClear();
  });
}

{
  const method = () => 1;
  const object = {method};
  suite.add('spy on a method, call and restore it', () => {
    const spy = moduleMocker.spyOn(object, 'method');
    assert.strictEqual(object.method(), 1);
    assert.strictEqual(spy.mock.calls.length, 1);
    spy.mockRestore();
    assert.strictEqual(object.method, method);
  });
}

for (const spyCount of [5, 500]) {
  const method = () => 1;
  const objects = Array.from({length: spyCount}, () => ({method}));
  const lastObject = objects.at(-1)!;
  suite.add(`create ${spyCount} spies and restore all`, () => {
    for (const object of objects) {
      moduleMocker.spyOn(object, 'method');
    }
    assert.ok(moduleMocker.isMockFunction(lastObject.method));
    moduleMocker.restoreAllMocks();
    assert.strictEqual(lastObject.method, method);
  });
}

class Service {
  connect() {}
  disconnect() {}
  read() {}
  write() {}
}

// A plain function has a `prototype`, which arrow functions and methods lack.
const createNamedFunction = (name: string) => {
  function identity(value: unknown) {
    return value;
  }
  return Object.defineProperty(identity, 'name', {value: name});
};

// Every function and class has a name, because `jest-mock` compiles a wrapper
// for each named function, and none for anonymous ones.
const createExport = (index: number, nameSuffix: string) => {
  const id = `${index}${nameSuffix}`;
  switch (index % 6) {
    case 0:
      return {
        [`Client${id}`]: class {
          close() {}
          open() {}
          send() {}
        },
      };
    case 1:
      return {
        [`Service${id}`]: class extends Service {
          reconnect() {}
        },
      };
    case 2:
      return {[`function${id}`]: createNamedFunction(`function${id}`)};
    case 3:
      return {[`constant${id}`]: index};
    case 4:
      return {
        [`object${id}`]: {
          format: (value: unknown) => String(value),
          limits: {max: index, min: 0},
          name: `object ${index}`,
        },
      };
    default:
      return {[`arrow${id}`]: (value: unknown) => value};
  }
};

const createModule = (
  exportCount: number,
  nameSuffix = '',
): Record<string, unknown> =>
  Object.assign(
    {},
    ...Array.from({length: exportCount}, (_, index) =>
      createExport(index, nameSuffix),
    ),
  );

let moduleCount = 0;

for (const exportCount of [10, 500]) {
  const moduleExports = createModule(exportCount);
  const metadata = moduleMocker.getMetadata(moduleExports)!;
  suite.add(`getMetadata, ${exportCount} exports`, () => {
    const {members} = moduleMocker.getMetadata(moduleExports)!;
    assert.strictEqual(Object.keys(members!).length, exportCount);
  });
  suite.add(
    `generateFromMetadata, ${exportCount} exports, repeated names`,
    () => {
      const mockedExports = moduleMocker.generateFromMetadata(metadata);
      assert.strictEqual(Object.keys(mockedExports).length, exportCount);
      assert.ok(moduleMocker.isMockFunction(mockedExports.Client0));
    },
  );
  suite.add(
    `generateFromMetadata, ${exportCount} exports, new names`,
    timer => {
      assert.ok(timer);
      const modules = Array.from({length: timer.count}, () => {
        const nameSuffix = `_${moduleCount++}`;
        return {
          metadata: moduleMocker.getMetadata(
            createModule(exportCount, nameSuffix),
          )!,
          nameSuffix,
        };
      });

      timer.start();
      for (const {metadata, nameSuffix} of modules) {
        const mockedExports = moduleMocker.generateFromMetadata(metadata);
        assert.strictEqual(Object.keys(mockedExports).length, exportCount);
        assert.ok(
          moduleMocker.isMockFunction(mockedExports[`Client0${nameSuffix}`]),
        );
      }
      timer.end(timer.count);
    },
  );
}

{
  const MockedService = moduleMocker.generateFromMetadata(
    moduleMocker.getMetadata(Service)!,
  );
  suite.add('create an instance of an automocked class', () => {
    const service = new MockedService();
    assert.ok(moduleMocker.isMockFunction(service.read));
    assert.strictEqual(MockedService.mock.instances.length, 1);
    MockedService.mockClear();
  });
}

await suite.run();
