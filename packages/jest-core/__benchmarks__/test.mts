/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what each extra entry in `projects` costs when all projects cover
 * the same files. The same generated test files run once in 1 project and once
 * in 26 projects, one test file in each.
 *
 * The projects differ only in `displayName` and `testMatch`, so
 * `buildContextsAndHasteMaps` in `src/cli/index.ts` builds one file index for
 * all of them. The rest of the cost per project is in reading its config,
 * searching the index for its tests, and what `jest-runtime` and
 * `@jest/transform` keep per project.
 *
 * `sampleJestWallTimes` passes `--no-cache`, so every run crawls the files
 * again: once if the projects share the index, and once per project if they
 * don't. It also turns off Watchman and the workers, so this measures neither
 * of them.
 *
 * This spawns the built CLI, so run `yarn build:js` first.
 *
 * To start the test, run:
 *   node packages/jest-core/__benchmarks__/test.mts
 *   node packages/jest-core/__benchmarks__/test.mts 50000
 *
 * The argument is the number of source files. Without it, the benchmark runs
 * with 1,000 and with 10,000 files. The output shows how many indexes the 26
 * projects used: more than 1 means that they no longer share one.
 *
 * `per extra project` is the difference between the two totals, divided by the
 * 25 extra projects. It grows with the number of files even with one index,
 * because every project searches all files for its tests. It is a small
 * difference between two larger numbers, so a few ms are noise. To compare two
 * revisions, use `yarn compare-benchmark`.
 */

import * as os from 'node:os';
import * as path from 'node:path';
import fs from 'graceful-fs';
import {reportResult} from '../../../benchmarks/reportResult.mts';
import {sampleJestWallTimes} from '../../../benchmarks/sampleJestWallTimes.mts';
import {formatSamples, median} from '../../../benchmarks/samples.mts';

const PROJECTS = 26;
const FILES_PER_DIRECTORY = 100;
const DEFAULT_FILE_COUNTS = [1000, 10_000];
const INDEX_COUNT_FILE = 'index-count.txt';

const CONFIG = `
const project = {
  rootDir: __dirname,
  testEnvironment: 'node',
  transform: {},
};

module.exports = {
  projects:
    process.env.BENCHMARK_PROJECTS === '1'
      ? [{...project, displayName: 'all', testMatch: ['<rootDir>/tests/*.test.js']}]
      : Array.from({length: ${PROJECTS}}, (_, index) => ({
          ...project,
          displayName: 'project ' + index,
          testMatch: ['<rootDir>/tests/' + index + '.test.js'],
        })),
  reporters: ['default', '<rootDir>/checkReporter.js'],
};
`;

// An error from `getLastError` makes Jest exit with a non-zero code.
const CHECK_REPORTER = `
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

module.exports = class CheckReporter {
  onRunComplete(testContexts, results) {
    try {
      assert.strictEqual(results.numPassedTests, ${PROJECTS}, 'passed tests');
      assert.strictEqual(
        testContexts.size,
        Number(process.env.BENCHMARK_PROJECTS),
        'projects that ran tests',
      );
      // Listing the files is slow enough to show up in the cost per project, so
      // an index that several projects share is checked once.
      const indexes = new Set(
        Array.from(testContexts, testContext => testContext.hasteFS),
      );
      for (const index of indexes) {
        const sources = index
          .getAllFiles()
          .filter(file => path.basename(file).startsWith('source'));
        assert.strictEqual(
          sources.length,
          Number(process.env.BENCHMARK_FILES),
          'source files in the index',
        );
      }
      fs.writeFileSync(
        path.join(__dirname, '${INDEX_COUNT_FILE}'),
        String(indexes.size),
      );
    } catch (error) {
      this.error = error;
      console.error(error);
    }
  }

  getLastError() {
    return this.error;
  }
};
`;

function writeFixture(cwd: string, fileCount: number) {
  fs.mkdirSync(path.join(cwd, 'tests'), {recursive: true});
  fs.writeFileSync(path.join(cwd, 'package.json'), '{"private": true}\n');
  fs.writeFileSync(path.join(cwd, 'jest.config.js'), CONFIG);
  fs.writeFileSync(path.join(cwd, 'checkReporter.js'), CHECK_REPORTER);

  for (let index = 0; index < fileCount; index++) {
    const directory = path.join(
      cwd,
      'src',
      String(Math.floor(index / FILES_PER_DIRECTORY)),
    );
    if (index % FILES_PER_DIRECTORY === 0) {
      fs.mkdirSync(directory, {recursive: true});
    }
    fs.writeFileSync(
      path.join(directory, `source${index}.js`),
      `module.exports = ${index};\n`,
    );
  }

  for (let index = 0; index < PROJECTS; index++) {
    fs.writeFileSync(
      path.join(cwd, 'tests', `${index}.test.js`),
      [
        `const value = require('../src/0/source${index}.js');`,
        `test('loads a source file', () => expect(value).toBe(${index}));`,
        '',
      ].join('\n'),
    );
  }
}

function timeProjects(cwd: string, fileCount: number, projectCount: number) {
  return sampleJestWallTimes(cwd, {
    BENCHMARK_FILES: String(fileCount),
    BENCHMARK_PROJECTS: String(projectCount),
  });
}

const args = process.argv.slice(2);
const fileCounts = args.length === 0 ? DEFAULT_FILE_COUNTS : args.map(Number);

if (
  args.length > 1 ||
  fileCounts.some(
    fileCount => !Number.isSafeInteger(fileCount) || fileCount < PROJECTS,
  )
) {
  throw new Error(
    `the only argument is the number of source files, at least ${PROJECTS}`,
  );
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jest-core-benchmark-'));

try {
  for (const fileCount of fileCounts) {
    const cwd = path.join(root, `files-${fileCount}`);
    writeFixture(cwd, fileCount);

    const oneSamples = timeProjects(cwd, fileCount, 1);
    const manySamples = timeProjects(cwd, fileCount, PROJECTS);
    const indexCount = Number(
      fs.readFileSync(path.join(cwd, INDEX_COUNT_FILE), 'utf8'),
    );
    const one = median(oneSamples);
    const many = median(manySamples);
    const perExtraProject = (many - one) / (PROJECTS - 1);

    console.log(
      [
        `${String(fileCount).padStart(6)} files`,
        `1 project ${one.toFixed(0)} ms`,
        `${PROJECTS} projects ${many.toFixed(0)} ms with ${indexCount} ${indexCount === 1 ? 'index' : 'indexes'}`,
        `per extra project ${perExtraProject.toFixed(1)} ms`,
        `(samples ${formatSamples(oneSamples)}, ${formatSamples(manySamples)})`,
      ].join(' | '),
    );
    reportResult({
      name: `${fileCount} files, 1 project: total`,
      unit: 'ms',
      value: one,
    });
    reportResult({
      name: `${fileCount} files, ${PROJECTS} projects: total`,
      unit: 'ms',
      value: many,
    });
    reportResult({
      name: `${fileCount} files: per extra project`,
      unit: 'ms',
      value: perExtraProject,
    });
  }
} finally {
  fs.rmSync(root, {force: true, recursive: true});
}
