/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {replacePathSepForRegex} from 'jest-regex-util';
import {createPathRemapper} from '../createPathRemapper';

test.each([
  {
    current: '/ci/2/repo',
    expected: '/ci/2/repo/src/a.js',
    file: '/ci/1/repo/src/a.js',
    saved: '/ci/1/repo',
  },
  {
    current: '/ci/2/repo/packages/a',
    expected: '/ci/2/repo/packages/b/b.js',
    file: '/ci/1/repo/packages/b/b.js',
    saved: '/ci/1/repo/packages/a',
  },
  {
    current: '/repo',
    expected: '/app2/src/a.js',
    file: '/app2/src/a.js',
    saved: '/app',
  },
  {current: '/repo', expected: '/repo', file: '/app', saved: '/app'},
  {
    current: '/repo',
    expected: '/repo/src/a.js',
    file: '/src/a.js',
    saved: '/',
  },
  {current: '/', expected: '/src/a.js', file: '/repo/src/a.js', saved: '/repo'},
  {
    current: '/my repo',
    expected: 'file:///my%20repo/src/a.js',
    file: 'file:///ci/1/src/a.js',
    saved: '/ci/1',
  },
  {
    current: '/repo',
    expected: '../src/a.js',
    file: '../src/a.js',
    saved: '/ci',
  },
  {
    current: 'C:\\b\\repo',
    expected: 'C:\\b\\repo\\src\\a.js',
    file: 'C:\\a\\repo\\src\\a.js',
    saved: 'C:\\a\\repo',
  },
  {
    current: 'C:\\b\\repo',
    expected: 'C:/b/repo/src/a.js',
    file: 'c:/a/repo/src/a.js',
    saved: 'C:\\a\\repo',
  },
  {
    current: 'C:\\b\\repo',
    expected: 'file:///C:/b/repo/src/a.js',
    file: 'file:///D:/src/a.js',
    saved: 'D:\\',
  },
  {
    current: 'C:\\b\\repo',
    expected: 'file:///C:/b/repo/src/a.js',
    file: 'file:///c:/a/repo/src/a.js',
    saved: 'C:\\a\\repo',
  },
  {
    current: 'C:\\b',
    expected: 'C:/b',
    file: 'C:/a/repo',
    saved: 'C:\\a\\repo',
  },
  {
    current: '/repo',
    expected: 'file:///repo/src/a.js?b#c',
    file: 'file:///c%c3%a9/~1/src/a.js?b#c',
    saved: '/c\u00E9/~1',
  },
  {
    current: '/repo',
    expected: 'file:///repo',
    file: 'file:///ci/1',
    saved: '/ci/1',
  },
  {
    current: '/repo',
    expected: 'file:///%2F',
    file: 'file:///%2F',
    saved: '/ci/1',
  },
  {
    current: 'D:\\',
    expected: 'D:\\src\\a.js',
    file: 'C:\\repo\\src\\a.js',
    saved: 'C:\\repo',
  },
])(
  'remaps $file from $saved to $current',
  ({current, expected, file, saved}) => {
    expect(createPathRemapper(saved, current).remapPath(file)).toBe(expected);
  },
);

test.each([
  {
    current: '/ci/2/repo',
    expected: `
    at log (/ci/2/repo/src/a.js:1:2)
    at /ci/2/repo/src/a.js:3:4
    at file:///ci/2/repo/src/a.mjs:5:6
    at other (/x/ci/1/repo/a.js:7:8)
    at node:internal/process/task_queues:1:1`,
    saved: '/ci/1/repo',
    stack: `
    at log (/ci/1/repo/src/a.js:1:2)
    at /ci/1/repo/src/a.js:3:4
    at file:///ci/1/repo/src/a.mjs:5:6
    at other (/x/ci/1/repo/a.js:7:8)
    at node:internal/process/task_queues:1:1`,
  },
  {
    current: '/repo',
    expected: `
    at log (/repo/src/a.js:1:2)
    at file:///repo/src/a.mjs:5:6
    at node:internal/process/task_queues:1:1`,
    saved: '/',
    stack: `
    at log (/src/a.js:1:2)
    at file:///src/a.mjs:5:6
    at node:internal/process/task_queues:1:1`,
  },
  {
    current: '/repo',
    expected: 'at log (/repo/src/(group)/src/[id]/a.js:1:2)',
    saved: '/',
    stack: 'at log (/src/(group)/src/[id]/a.js:1:2)',
  },
  {
    current: 'D:\\b\\repo',
    expected: 'at log (D:\\b\\repo\\src\\a.js:1:2)',
    saved: 'C:\\a\\repo',
    stack: 'at log (C:\\a\\repo\\src\\a.js:1:2)',
  },
])(
  'remaps a stack trace from $saved to $current',
  ({current, expected, saved, stack}) => {
    expect(createPathRemapper(saved, current).remapStack(stack)).toBe(expected);
  },
);

test.each([
  {current: '/my.repo/src/', pattern: '/app/src/', same: true},
  {
    current: replacePathSepForRegex(String.raw`/my\.repo/(a|b)/`),
    pattern: replacePathSepForRegex('/app/(a|b)/'),
    same: true,
  },
  {current: '^/my.repo/a|^/my.repo/b', pattern: '^/app/a|^/app/b', same: true},
  {current: '/my.repo/src/app/', pattern: '/app/src/app/', same: true},
  {current: '**/app/*.js', pattern: '**/app/*.js', same: true},
  {current: '/app/', pattern: '/app/', same: true},
  {current: '/my.repo/lib/', pattern: '/app/src/', same: false},
  {current: '/my.repo2/', pattern: '/app2/', same: false},
])(
  'compares the pattern $pattern of /app with $current of /my.repo',
  ({current, pattern, same}) => {
    const {isSamePattern} = createPathRemapper('/app', '/my.repo');

    expect(isSamePattern(pattern, current)).toBe(same);
  },
);

test('compares globs in directories with special characters', () => {
  const {isSamePattern} = createPathRemapper('/ci/(1)/repo', '/ci/[2]/repo');

  expect(
    isSamePattern(
      String.raw`!/ci/\(1\)/repo/src/*.js`,
      String.raw`!/ci/\[2\]/repo/src/*.js`,
    ),
  ).toBe(true);
});
