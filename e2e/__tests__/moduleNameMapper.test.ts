/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {extractSummary, replaceJestBuildLineNumbers} from '../Utils';
import runJest, {json as runWithJson} from '../runJest';

test('moduleNameMapper wrong configuration', () => {
  const {stderr, exitCode} = runJest('module-name-mapper-wrong-config');
  const {rest} = extractSummary(stderr);

  expect(exitCode).toBe(1);
  expect(replaceJestBuildLineNumbers(rest)).toMatchSnapshot();
});

test('moduleNameMapper wrong array configuration', () => {
  const {stderr, exitCode} = runJest('module-name-mapper-wrong-array-config');
  const {rest} = extractSummary(stderr);

  expect(exitCode).toBe(1);
  expect(replaceJestBuildLineNumbers(rest)).toMatchSnapshot();
});

test('moduleNameMapper correct configuration', () => {
  const {stderr, exitCode} = runJest('module-name-mapper-correct-config', [], {
    stripAnsi: true,
  });
  const {rest} = extractSummary(stderr);

  expect(exitCode).toBe(0);
  expect(rest).toMatchSnapshot();
});

test('moduleNameMapper correct configuration mocking module of absolute path', () => {
  const {stderr, exitCode} = runJest(
    'module-name-mapper-correct-mock-absolute-path',
    [],
    {
      stripAnsi: true,
    },
  );
  const {rest} = extractSummary(stderr);

  expect(exitCode).toBe(0);
  expect(rest).toMatchSnapshot();
});

test('moduleNameMapper with mocking', () => {
  const {json} = runWithJson('module-name-mapper-mock');
  expect(json.numTotalTests).toBe(2);
  expect(json.success).toBe(true);
});

test('moduleNameMapper with mocks of names mapped to one file', () => {
  const {exitCode, stderr, stdout} = runJest(
    'module-name-mapper-mock-shared-file',
  );
  const output = stdout + stderr;

  expect(exitCode).toBe(0);
  expect(output.match(/The mock of/g)).toHaveLength(1);
  expect(output).toContain(
    "The mock of '@/image1.png' also applies to '@/image2.png', because `moduleNameMapper` maps both to '<rootDir>/stub.js'",
  );
});

test.each([
  ['globalSetup', 'hook.js'],
  ['globalSetup', 'hook.mjs'],
  ['globalTeardown', 'hook.js'],
  ['globalTeardown', 'hook.mjs'],
  ['testEnvironment', 'environment.js'],
])('moduleNameMapper applies to a %s in %s', (option, filename) => {
  const {exitCode, stdout} = runJest('module-name-mapper-global-modules', [
    `--${option}=<rootDir>/${filename}`,
  ]);

  expect(stdout).toBe(`${filename}: own code got stub, package got original`);
  expect(exitCode).toBe(0);
});
