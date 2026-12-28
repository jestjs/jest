/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
import * as path from 'node:path';
import chalk from 'chalk';
import execa from 'execa';
import fs from 'graceful-fs';
import stripJsonComments from 'strip-json-comments';
/* eslint-disable import-x/order */
import tempy from 'tempy';
import {getPackagesWithTsConfig} from './buildUtils.mjs';
const require = createRequire(import.meta.url);

const rootPackageJson = require('../package.json');

const tsconfigBasePackage = Object.keys(rootPackageJson.devDependencies).find(
  packageName => packageName.startsWith('@tsconfig'),
);
/* eslint-enable import-x/order */

const nodeTypesPackage = `@types/node@${rootPackageJson.devDependencies['@types/node']}`;

const baseTsConfig = JSON.parse(
  stripJsonComments(
    fs.readFileSync(require.resolve('../tsconfig.json'), 'utf8'),
  ),
);

/* eslint-disable sort-keys */
const tsConfig = {
  extends: baseTsConfig.extends,
  compilerOptions: {
    module: 'commonjs',
    moduleResolution: 'node',
    noEmit: true,
    skipLibCheck: false,
  },
};
/* eslint-enable sort-keys */

const tsVersion = '5.7';

const publishedPackages = getPackagesWithTsConfig().filter(
  ({pkg}) => !pkg.private && pkg.types,
);

function verifyTypes(ts, cwd, esModuleInterop) {
  const indexFile = path.join(cwd, 'index.ts');
  const {config, error} = ts.readConfigFile(
    path.join(cwd, 'tsconfig.json'),
    ts.sys.readFile,
  );
  const {errors, options} = ts.parseJsonConfigFileContent(config, ts.sys, cwd, {
    esModuleInterop,
  });
  const program = ts.createProgram([indexFile], options);

  // Only our own files, as errors inside third-party types are not ours to fix
  const filesToCheck = [
    indexFile,
    ...publishedPackages.map(({packageDir, pkg}) =>
      path.join(packageDir, pkg.types),
    ),
  ];
  const diagnostics = [
    ...(error ? [error] : []),
    ...errors,
    ...program.getOptionsDiagnostics(),
    ...program.getGlobalDiagnostics(),
    ...filesToCheck.flatMap(fileName => {
      const sourceFile = program.getSourceFile(fileName);
      assert.ok(sourceFile, `TypeScript did not load ${fileName}`);

      return [
        ...program.getSyntacticDiagnostics(sourceFile),
        ...program.getSemanticDiagnostics(sourceFile),
      ];
    }),
  ];

  if (diagnostics.length > 0) {
    console.error(
      ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCanonicalFileName: fileName => fileName,
        getCurrentDirectory: () => process.cwd(),
        getNewLine: () => '\n',
      }),
    );
  }

  return diagnostics.length === 0;
}

function smoketest() {
  const cwd = tempy.directory();

  try {
    fs.writeFileSync(
      path.join(cwd, '.yarnrc.yml'),
      // the CI defaults that protect a real lockfile break the throwaway one,
      // and the age gate has to match ours or this project resolves versions we never would
      [
        'enableHardenedMode: false',
        'enableImmutableInstalls: false',
        'nodeLinker: node-modules',
        'npmMinimalAgeGate: 3d',
        '',
      ].join('\n'),
    );
    execa.sync('yarn', ['init', '--yes'], {cwd, stdio: 'inherit'});
    execa.sync(
      'yarn',
      [
        'add',
        `typescript@~${tsVersion}`,
        tsconfigBasePackage,
        nodeTypesPackage,
      ],
      {cwd, stdio: 'inherit'},
    );
    fs.writeFileSync(
      path.join(cwd, 'tsconfig.json'),
      JSON.stringify(tsConfig, null, 2),
    );
    fs.writeFileSync(
      path.join(cwd, 'index.ts'),
      publishedPackages
        .map(
          ({packageDir}, index) =>
            `import package${index} = require('${packageDir}');`,
        )
        .join('\n'),
    );

    const ts = createRequire(path.join(cwd, 'index.ts'))('typescript');

    for (const esModuleInterop of [true, false]) {
      const description = `the types of ${publishedPackages.length} packages with TypeScript ${ts.version} and \`esModuleInterop: ${esModuleInterop}\``;

      if (verifyTypes(ts, cwd, esModuleInterop)) {
        console.log(
          chalk.inverse.green(` Successfully checked ${description} `),
        );
      } else {
        console.error(chalk.inverse.red(` Found errors in ${description} `));
        process.exitCode = 1;
      }
    }
  } finally {
    fs.rmSync(cwd, {force: true, recursive: true});
  }
}

console.log(chalk.inverse(` Running smoketest using TypeScript@${tsVersion} `));
smoketest();
