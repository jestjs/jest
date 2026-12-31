/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Measures what it costs to create an error and read its `stack` while
 * `SourceMapSupport` is installed. Each stack has 10 frames, all in one
 * generated file.
 *
 * The files:
 *  - registered: Jest transformed the file, and its map is in the registry.
 *  - inline: the file is not in the registry, and has its map in a
 *    `sourceMappingURL` comment.
 *  - external: the same, but the comment names a `.map` file.
 *  - unmapped: the file has no map, so its text is searched for a comment.
 *
 * The stacks:
 *  - first: nothing about the file is known yet, as for the first stack in a
 *    worker. This includes reading and parsing the map.
 *  - next test file: another test file in the same worker starts, and has an error
 *    in the same generated file. This includes `install`.
 *  - same test file: every later stack in one test file.
 *
 * A case costs about as much as `first` if it has to read and parse the map again.
 *
 * This loads the measured code from `src` through Babel, and other packages from
 * their build.
 *
 * To start the test, build the repo and run:
 *   node --allow-natives-syntax packages/jest-source-map/__benchmarks__/test.mts
 */

import * as assert from 'node:assert';
import {createRequire} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {mock} from 'node:test';
import {compileFunction} from 'node:vm';
import {transformSync} from '@babel/core';
import {Suite} from 'bench-node';
import fs from 'graceful-fs';
import {createTableReporter} from '../../../benchmarks/createTableReporter.mts';
import type {SourceMapRegistry} from '../src/types';

const require = createRequire(import.meta.url);
require('@babel/register')({
  cwd: path.resolve(import.meta.dirname, '../../..'),
  extensions: ['.ts', '.js'],
});

const FRAMES = 10;

const FILE_KINDS = ['registered', 'inline', 'external', 'unmapped'] as const;

interface GeneratedFile {
  createError: () => Error;
  expectedLocations: Array<string>;
  sourceMaps: SourceMapRegistry;
}

// The parsed maps are kept in module state, so an empty cache needs new modules.
function loadSourceMapSupport() {
  // A `require` function keeps every module that it loaded.
  const freshRequire = createRequire(import.meta.url);
  for (const modulePath of [
    '../src/SourceMapCache',
    '../src/SourceMapSupport',
  ]) {
    delete freshRequire.cache[freshRequire.resolve(modulePath)];
  }
  const {SourceMapSupport} = freshRequire(
    '../src/SourceMapSupport',
  ) as typeof import('../src/SourceMapSupport');
  return new SourceMapSupport();
}

const getFunctionHeader = (index: number) =>
  `export function step${index}(remaining) {`;

// The functions of one stack are spread over the whole file.
const getSource = (functionCount: number) =>
  Array.from(
    {length: functionCount},
    (_, i) => `
${getFunctionHeader(i)}
  if (remaining === 0) {
    return new Error('failed');
  }
  return step${(i + functionCount / FRAMES) % functionCount}(remaining - 1);
}
`,
  ).join('');

function getOriginalLocations(filename: string, functionCount: number) {
  const lines = getSource(functionCount).split('\n');
  return Array.from({length: FRAMES}, (_, frame) => {
    const functionIndex = (FRAMES - 1 - frame) * (functionCount / FRAMES);
    const headerLine = lines.indexOf(getFunctionHeader(functionIndex)) + 1;
    return frame === 0
      ? `${filename}:${headerLine + 2}:12`
      : `${filename}:${headerLine + 4}:10`;
  });
}

const getLocations = (stack: string) =>
  stack
    .split('\n')
    .slice(1)
    .map(line => /\((.+)\)$/.exec(line)?.[1]);

function getGeneratedLocations(createError: () => Error) {
  const {prepareStackTrace} = Error;
  Error.prepareStackTrace = (_, frames) =>
    frames.map(
      frame =>
        `${frame.getFileName()}:${frame.getLineNumber()}:${frame.getColumnNumber()}`,
    );
  const locations = createError().stack as unknown as Array<string>;
  Error.prepareStackTrace = prepareStackTrace;
  return locations;
}

function generateFile(
  directory: string,
  functionCount: number,
  kind: (typeof FILE_KINDS)[number],
): GeneratedFile {
  const filename = path.join(directory, `${kind}${functionCount}.js`);
  const {code, map} = transformSync(getSource(functionCount), {
    babelrc: false,
    compact: false,
    configFile: false,
    filename,
    plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
    sourceMaps: kind === 'inline' ? 'both' : true,
  })!;
  const sourceMapPath = `${filename}.map`;
  const comment =
    kind === 'external'
      ? `\n//# sourceMappingURL=${path.basename(sourceMapPath)}`
      : '';
  fs.writeFileSync(filename, code! + comment);
  if (kind === 'registered' || kind === 'external') {
    fs.writeFileSync(sourceMapPath, JSON.stringify(map));
  }
  const sourceMaps = new Map(
    kind === 'registered' ? [[filename, sourceMapPath]] : [],
  );

  const moduleExports: Record<string, (remaining: number) => Error> = {};
  compileFunction(code!, ['exports'], {filename})(moduleExports);
  const createError = () => {
    // Babel raises the limit when it loads.
    Error.stackTraceLimit = FRAMES;
    return moduleExports.step0(FRAMES - 1);
  };

  const generatedLocations = getGeneratedLocations(createError);
  const originalLocations = getOriginalLocations(filename, functionCount);
  assert.notDeepStrictEqual(generatedLocations, originalLocations);

  return {
    createError,
    expectedLocations:
      kind === 'unmapped' ? generatedLocations : originalLocations,
    sourceMaps,
  };
}

function checkStacks({
  createError,
  expectedLocations,
  sourceMaps,
}: GeneratedFile) {
  const checkStack = () => {
    assert.deepStrictEqual(
      getLocations(createError().stack!),
      expectedLocations,
    );
  };

  for (let i = 0; i < 2; i++) {
    const support = loadSourceMapSupport();
    support.install(sourceMaps);
    const readFile = mock.method(fs, 'readFileSync');
    checkStack();
    const readCount = readFile.mock.callCount();
    readFile.mock.restore();
    assert.notStrictEqual(readCount, 0, 'The first stack has to read a file');

    checkStack();
    support.install(new Map(sourceMaps));
    checkStack();
  }
}

const suite = new Suite({reporter: createTableReporter('ms')});
const temporaryDirectory = fs.mkdtempSync(
  path.join(os.tmpdir(), 'jest-source-map-benchmark-'),
);

try {
  for (const kind of FILE_KINDS) {
    for (const functionCount of [20, 5000]) {
      const file = generateFile(temporaryDirectory, functionCount, kind);
      checkStacks(file);

      const {createError, sourceMaps} = file;
      const support = loadSourceMapSupport();
      const name = `${kind}, ${functionCount} functions`;

      // Loading the modules is not measured, but takes longer than a small map.
      suite.add(`${name}: first`, {maxTime: 0.2}, timer => {
        loadSourceMapSupport().install(sourceMaps);
        timer!.start();
        void createError().stack;
        timer!.end(1);
      });
      suite.add(`${name}: next test file`, timer => {
        support.install(sourceMaps);
        timer!.start();
        for (let i = 0; i < timer!.count; i++) {
          support.install(new Map(sourceMaps));
          void createError().stack;
        }
        timer!.end(timer!.count);
      });
      suite.add(`${name}: same test file`, timer => {
        support.install(sourceMaps);
        timer!.start();
        for (let i = 0; i < timer!.count; i++) {
          void createError().stack;
        }
        timer!.end(timer!.count);
      });
    }
  }

  await suite.run();
} finally {
  fs.rmSync(temporaryDirectory, {force: true, recursive: true});
}
