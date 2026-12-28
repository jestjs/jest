/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import runJest from '../runJest';

const testRootDir = path.resolve(__dirname, '..', '..');

const removeStackTraces = (stdout: string) =>
  stdout.replaceAll(
    /at (new Promise \(<anonymous>\)|.+:\d+:\d+\)?)/g,
    'at <stacktrace>',
  );

const normalizeSnapshotPaths = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(normalizeSnapshotPaths);
  }

  if (value === null || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      key === 'snapshotPath' && typeof child === 'string'
        ? child
            .replaceAll(testRootDir, '/MOCK_ABSOLUTE_PATH')
            .replaceAll('\\', '/')
        : normalizeSnapshotPaths(child),
    ]),
  );
};

test('that the failureDetails property is set', () => {
  const {stdout, stderr} = runJest('failureDetails-property', [
    'tests.test.js',
  ]);

  // safety check: if the reporter errors it'll show up here
  expect(stderr).toBe('');

  const output = normalizeSnapshotPaths(JSON.parse(removeStackTraces(stdout)));

  expect(output).toMatchInlineSnapshot(`
    Array [
      Array [
        Object {
          "matcherResult": Object {
            "actual": true,
            "expected": false,
            "message": "expect(received).toBe(expected) // Object.is equality

    Expected: false
    Received: true",
            "name": "toBe",
            "pass": false,
          },
        },
      ],
      Array [
        Object {
          "matcherResult": Object {
            "actual": true,
            "expected": false,
            "message": "expect(received).toBe(expected) // Object.is equality

    Expected: false
    Received: true",
            "name": "toBe",
            "pass": false,
          },
        },
      ],
      Array [
        Object {
          "matcherResult": Object {
            "actual": "{
      "p1": "hello",
      "p2": "world",
    }",
            "expected": "{
      "p1": "hello",
      "p2": "sunshine",
    }",
            "message": "expect(received).toMatchInlineSnapshot(snapshot)

    Snapshot name: \`my test a snapshot failure 1\`

    - Snapshot  - 1
    + Received  + 1

      {
        "p1": "hello",
    -   "p2": "sunshine",
    +   "p2": "world",
      }",
            "name": "toMatchInlineSnapshot",
            "pass": false,
          },
        },
      ],
      Array [
        Object {
          "matcherResult": Object {
            "actual": "{
      "p1": "hello",
      "p2": "world",
    }",
            "expected": "{
      "p1": "hello",
      "p2": "sunshine",
    }",
            "message": "expect(received).toMatchSnapshot()

    Snapshot name: \`my test an external snapshot failure 1\`

    - Snapshot  - 1
    + Received  + 1

      {
        "p1": "hello",
    -   "p2": "sunshine",
    +   "p2": "world",
      }",
            "name": "toMatchSnapshot",
            "pass": false,
            "snapshotPath": "/MOCK_ABSOLUTE_PATH/e2e/failureDetails-property/__tests__/__snapshots__/tests.test.js.snap",
          },
        },
      ],
      Array [
        Object {},
      ],
      Array [
        Object {
          "message": "expect(received).rejects.toThrow()

    Received promise resolved instead of rejected
    Resolved to value: 1",
        },
      ],
    ]
  `);
});
