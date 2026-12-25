/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {TestPathPatterns} from '@jest/pattern';
import {makeGlobalConfig} from '@jest/test-utils';
import type {Config} from '@jest/types';
import getNoTestsFoundMessage from '../getNoTestsFoundMessage';
import type {TestRunData} from '../types';

jest.mock('jest-util', () => ({
  ...jest.requireActual<typeof import('jest-util')>('jest-util'),
  isInteractive: true,
}));

describe('getNoTestsFoundMessage', () => {
  function createGlobalConfig(options?: Partial<Config.GlobalConfig>) {
    return makeGlobalConfig({
      rootDir: '/root/dir',
      testPathPatterns: new TestPathPatterns(['/path/pattern']),
      ...options,
    });
  }

  test('returns correct message when monitoring only failures', () => {
    const config = createGlobalConfig({onlyFailures: true});
    expect(getNoTestsFoundMessage([], config)).toMatchSnapshot();
  });

  test('returns correct message when monitoring only changed', () => {
    const config = createGlobalConfig({onlyChanged: true});
    expect(getNoTestsFoundMessage([], config)).toMatchSnapshot();
  });

  test('returns correct message with verbose option', () => {
    const config = createGlobalConfig({verbose: true});
    expect(getNoTestsFoundMessage([], config)).toMatchSnapshot();
  });

  test('returns correct message without options', () => {
    const config = createGlobalConfig();
    expect(getNoTestsFoundMessage([], config)).toMatchSnapshot();
  });

  test('returns correct message with passWithNoTests', () => {
    const config = createGlobalConfig({passWithNoTests: true});
    expect(getNoTestsFoundMessage([], config)).toMatchSnapshot();
  });

  describe('with paths that --findRelatedTests skipped', () => {
    const testRun = (skippedPaths: Array<string>) =>
      ({
        context: {config: {rootDir: '/root/dir'}},
        matches: {allTests: 0, skippedPaths, tests: []},
      }) as unknown as TestRunData[number];
    // The paths are shown relative to rootDir with the platform's separator.
    const withSlashes = (message: string) => message.replaceAll('\\', '/');

    test('lists a path every project skipped', () => {
      const config = createGlobalConfig({findRelatedTests: true});
      const {message} = getNoTestsFoundMessage(
        [testRun(['/root/dir/src/foo.ts'])],
        config,
      );
      expect(withSlashes(message)).toMatchSnapshot();
    });

    test('lists them with passWithNoTests too', () => {
      const config = createGlobalConfig({
        findRelatedTests: true,
        passWithNoTests: true,
      });
      const {message} = getNoTestsFoundMessage(
        [testRun(['/root/dir/src/foo.ts', '/root/dir/src/bar.css'])],
        config,
      );
      expect(withSlashes(message)).toMatchSnapshot();
    });

    test('lists at most 10 paths', () => {
      const config = createGlobalConfig({findRelatedTests: true});
      const skippedPaths = Array.from(
        {length: 12},
        (_, index) => `/root/dir/src/file-${index + 1}.ts`,
      );
      const {message} = getNoTestsFoundMessage([testRun(skippedPaths)], config);
      expect(withSlashes(message)).toContain('src/file-10.ts');
      expect(withSlashes(message)).not.toContain('src/file-11.ts');
      expect(message).toContain('and 2 more');
    });

    test('leaves out a path another project knows', () => {
      const config = createGlobalConfig({
        findRelatedTests: true,
        passWithNoTests: true,
      });
      const {message} = getNoTestsFoundMessage(
        [testRun(['/root/dir/src/foo.ts']), testRun([])],
        config,
      );
      expect(withSlashes(message)).not.toContain('src/foo.ts');
    });
  });

  test('returns correct message with findRelatedTests', () => {
    const config = createGlobalConfig({findRelatedTests: true});
    expect(getNoTestsFoundMessage([], config)).toMatchSnapshot();
    expect(
      getNoTestsFoundMessage([], {...config, passWithNoTests: true}),
    ).toMatchSnapshot();
  });
});
