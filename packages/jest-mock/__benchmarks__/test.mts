/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures creating and calling mocks, spying on a method, and automocking.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-mock/__benchmarks__/test.mts
 */

import {Suite} from 'bench-node';
import {ModuleMocker} from 'jest-mock';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';

const CALL_COUNT = 1000;

const moduleMocker = new ModuleMocker(globalThis);
const suite = new Suite({reporter: createTableReporter('µs')});

suite.add('create a mock', () => {
  moduleMocker.fn();
});
suite.add('create a mock with an implementation', () => {
  moduleMocker.fn(() => 1);
});

{
  const mock = moduleMocker.fn();
  suite.add(`${CALL_COUNT} calls`, () => {
    for (let i = 0; i < CALL_COUNT; i++) {
      mock(i);
    }
    mock.mockClear();
  });
}

{
  const mock = moduleMocker.fn((value: number) => value);
  suite.add(`${CALL_COUNT} calls with an implementation`, () => {
    for (let i = 0; i < CALL_COUNT; i++) {
      mock(i);
    }
    mock.mockClear();
  });
}

{
  const object = {method: () => 1};
  suite.add('spy on a method, call and restore it', () => {
    const spy = moduleMocker.spyOn(object, 'method');
    object.method();
    spy.mockRestore();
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

// Every export has a name, because `jest-mock` compiles a wrapper for each
// named function, and none for anonymous ones.
const createExport = (index: number) => {
  switch (index % 5) {
    case 0:
      return {
        [`Client${index}`]: class {
          close() {}
          open() {}
          send() {}
        },
      };
    case 1:
      return {
        [`Service${index}`]: class extends Service {
          reconnect() {}
        },
      };
    case 2:
      return {[`function${index}`]: createNamedFunction(`function${index}`)};
    default:
      return {[`arrow${index}`]: (value: unknown) => value};
  }
};

const createModule = (exportCount: number): Record<string, unknown> =>
  Object.assign(
    {},
    ...Array.from({length: exportCount}, (_, index) => createExport(index)),
  );

for (const exportCount of [10, 500]) {
  const moduleExports = createModule(exportCount);
  const metadata = moduleMocker.getMetadata(moduleExports)!;
  suite.add(`getMetadata, ${exportCount} exports`, () => {
    moduleMocker.getMetadata(moduleExports);
  });
  suite.add(`generateFromMetadata, ${exportCount} exports`, () => {
    moduleMocker.generateFromMetadata(metadata);
  });
}

{
  const MockedService = moduleMocker.generateFromMetadata(
    moduleMocker.getMetadata(Service)!,
  );
  suite.add('create an instance of an automocked class', () => {
    // eslint-disable-next-line no-new
    new MockedService();
    MockedService.mockClear();
  });
}

await suite.run();
