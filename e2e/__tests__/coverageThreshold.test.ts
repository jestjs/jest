/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'path';
import {cleanup, extractSummary, writeFiles} from '../Utils';
import runJest from '../runJest';

const DIR = path.resolve(__dirname, '../coverage-threshold');

beforeEach(() => cleanup(DIR));
afterAll(() => cleanup(DIR));

test('exits with 1 if coverage threshold is not met', () => {
  const pkgJson = {
    jest: {
      collectCoverage: true,
      collectCoverageFrom: ['**/*.js'],
      coverageThreshold: {
        global: {
          lines: 90,
        },
      },
    },
  };

  writeFiles(DIR, {
    '__tests__/a-banana.js': `
      require('../not-covered.js');
      test('banana', () => expect(1).toBe(1));
    `,
    'not-covered.js': `
      module.exports = () => {
        return 1 + 2;
      };
    `,
    'package.json': JSON.stringify(pkgJson, null, 2),
  });

  const {stdout, stderr, exitCode} = runJest(
    DIR,
    ['--coverage', '--ci=false'],
    {stripAnsi: true},
  );
  const {rest, summary} = extractSummary(stderr);

  expect(exitCode).toBe(1);
  expect(rest).toMatchSnapshot();
  expect(summary).toMatchSnapshot();
  expect(stdout).toMatchSnapshot('stdout');
});

test('exits with 1 if path threshold group is not found in coverage data', () => {
  const pkgJson = {
    jest: {
      collectCoverage: true,
      collectCoverageFrom: ['**/*.js'],
      coverageThreshold: {
        'apple.js': {
          lines: 100,
        },
      },
    },
  };

  writeFiles(DIR, {
    '__tests__/banana.test.js': `
      const banana = require('../banana.js');
      test('banana', () => expect(banana()).toBe(3));
    `,
    'banana.js': `
      module.exports = () => {
        return 1 + 2;
      };
    `,
    'package.json': JSON.stringify(pkgJson, null, 2),
  });

  const {stdout, stderr, exitCode} = runJest(
    DIR,
    ['--coverage', '--ci=false'],
    {stripAnsi: true},
  );
  const {rest, summary} = extractSummary(stderr);

  expect(exitCode).toBe(1);
  expect(rest).toMatchSnapshot();
  expect(summary).toMatchSnapshot();
  expect(stdout).toMatchSnapshot('stdout');
});

test('exits with 0 if global threshold group is not found in coverage data', () => {
  const pkgJson = {
    jest: {
      collectCoverage: true,
      collectCoverageFrom: ['**/*.js'],
      coverageThreshold: {
        'banana.js': {
          lines: 100,
        },
        global: {
          lines: 100,
        },
      },
    },
  };

  writeFiles(DIR, {
    '__tests__/banana.test.js': `
      const banana = require('../banana.js');
      test('banana', () => expect(banana()).toBe(3));
    `,
    'banana.js': `
      module.exports = () => {
        return 1 + 2;
      };
    `,
    'package.json': JSON.stringify(pkgJson, null, 2),
  });

  const {stdout, exitCode} = runJest(DIR, ['--coverage', '--ci=false'], {
    stripAnsi: true,
  });

  expect(exitCode).toBe(0);
  expect(stdout).toMatchSnapshot('stdout');
});

test('exits with 1 if coverage threshold of the rest of non matched paths is not met', () => {
  const pkgJson = {
    jest: {
      collectCoverage: true,
      collectCoverageFrom: ['**/*.js'],
      coverageThreshold: {
        '**/*.js': {
          branches: 50,
          functions: 50,
          lines: 50,
          statements: 50,
        },
        global: {
          // When **/*.js matches all files, no files are bucketed to global
          // (subtraction leaves nothing). Fallback uses all files (~85% aggregate).
          // Threshold must exceed ~85% to trigger failure.
          branches: 90,
          functions: 90,
          lines: 90,
          statements: 90,
        },
      },
      testRegex: '.*\\.test\\.js$',
    },
  };
  writeFiles(DIR, {
    'package.json': JSON.stringify(pkgJson, null, 2),
    'product.js': `
      function product(a, b) {
      // let's simulate 50% branch coverage (both branches do the same thing)
        if (a > 0) {
          return a * b;
        } else {
          return a * b;
        }
      }

      module.exports = product;
    `,
    'product.test.js': `
      test('multiplies 2 * 3 to equal 6', () => {
        const sum = require('./product');
        expect(sum(2, 3)).toBe(6);
      });
    `,
    'sum-01.js': `
      function sum(a, b) {
        return a + b;
      }

      module.exports = sum;
    `,
    'sum-01.test.js': `
      test('adds 1 + 2 to equal 3', () => {
        const sum = require('./sum-01');
        expect(sum(1, 2)).toBe(3);
      });
    `,
    'sum-02.js': `
      function sum(a, b) {
        return a + b;
      }

      module.exports = sum;
    `,
    'sum-02.test.js': `
      test('adds 1 + 2 to equal 3', () => {
        const sum = require('./sum-02');
        expect(sum(1, 2)).toBe(3);
      });
    `,
    'sum-03.js': `
      function sum(a, b) {
        return a + b;
      }

      module.exports = sum;
    `,
    'sum-03.test.js': `
      test('adds 1 + 2 to equal 3', () => {
        const sum = require('./sum-03');
        expect(sum(1, 2)).toBe(3);
      });
    `,
    'sum-04.js': `
      function sum(a, b) {
        return a + b;
      }

      module.exports = sum;
    `,
    'sum-04.test.js': `
      test('adds 1 + 2 to equal 3', () => {
        const sum = require('./sum-04');
        expect(sum(1, 2)).toBe(3);
      });
    `,
  });

  const {stdout, stderr, exitCode} = runJest(
    DIR,
    ['--coverage', '--ci=false'],
    {stripAnsi: true},
  );
  const {rest, summary} = extractSummary(stderr);

  expect(exitCode).toBe(1);
  expect(rest).toContain(
    'Jest: Coverage for branches (50%) does not meet "global" threshold (90%)',
  );
  expect(summary).toMatchSnapshot();
  expect(stdout).toMatchSnapshot('stdout');
});

test('exits with 1 if coverage threshold of matched paths is not met independently from global threshold', () => {
  const pkgJson = {
    jest: {
      collectCoverage: true,
      collectCoverageFrom: ['**/*.js'],
      coverageThreshold: {
        global: {
          lines: 70,
        },
        'product.js': {
          lines: 80,
        },
      },
      testRegex: '.*\\.test\\.js$',
    },
  };
  writeFiles(DIR, {
    'package.json': JSON.stringify(pkgJson, null, 2),
    'product.js': `
      function product(a, b) {
      // let's simulate 50% branch coverage (both branches do the same thing)
        if (a > 0) {
          return a * b;
        } else {
          return a * b;
        }
      }

      module.exports = product;
    `,
    'product.test.js': `
      test('multiplies 2 * 3 to equal 6', () => {
        const sum = require('./product');
        expect(sum(2, 3)).toBe(6);
      });
    `,
  });

  const {stdout, stderr, exitCode} = runJest(
    DIR,
    ['--coverage', '--ci=false'],
    {stripAnsi: true},
  );
  const {rest, summary} = extractSummary(stderr);

  expect(exitCode).toBe(1);
  expect(rest).toContain(
    'Jest: Coverage for lines (75%) does not meet "product.js" threshold (80%)',
  );
  expect(summary).toMatchSnapshot();
  expect(stdout).toMatchSnapshot('stdout');
});

test('matches relative threshold globs in a working directory containing brackets', () => {
  const dir = path.join(DIR, '[app]');
  writeFiles(dir, {
    'banana.test.js': `
      const banana = require('./src/banana');
      test('loads banana', () => expect(typeof banana).toBe('function'));
    `,
    'package.json': JSON.stringify({
      jest: {coverageThreshold: {'./src/[ab]*.js': {functions: 100}}},
    }),
    'src/banana.js': 'module.exports = () => 3;',
  });

  const {exitCode, stderr} = runJest(dir, ['--coverage'], {stripAnsi: true});

  expect(exitCode).toBe(1);
  expect(stderr).toContain(
    `Coverage for functions (0%) does not meet "${path.join(dir, 'src/banana.js')}" threshold (100%)`,
  );
});

test('file is matched by all path and glob threshold groups', () => {
  const pkgJson = {
    jest: {
      collectCoverage: true,
      collectCoverageFrom: ['**/*.js'],
      coverageThreshold: {
        './': {
          lines: 100,
        },
        './ban*.js': {
          lines: 100,
        },
        './banana.js': {
          lines: 100,
        },
      },
    },
  };

  writeFiles(DIR, {
    '__tests__/banana.test.js': `
      const banana = require('../banana.js');
      test('banana', () => expect(3).toBe(3));
    `,
    'banana.js': `
      module.exports = () => {
        return 1 + 2;
      };
    `,
    'package.json': JSON.stringify(pkgJson, null, 2),
  });

  const {stdout, stderr, exitCode} = runJest(
    DIR,
    ['--coverage', '--ci=false'],
    {stripAnsi: true},
  );
  const {rest, summary} = extractSummary(
    /* This test also runs on windows and when the glob fails it outputs
    the system specific absolute path to the test file. */
    stderr.replace(
      path.resolve(DIR, './banana.js'),
      '<<FULL_PATH_TO_BANANA_JS>>',
    ),
  );

  expect(exitCode).toBe(1);
  expect(rest).toMatchSnapshot();
  expect(summary).toMatchSnapshot();
  expect(stdout).toMatchSnapshot('stdout');
});

describe('shard', () => {
  // A shard runs a subset of the test files, so it only ever covers part of
  // the project. Checking a `global` threshold against that fails for every
  // shard no matter how well covered the code is (#12751).
  const pkgJson = {
    jest: {
      collectCoverage: true,
      collectCoverageFrom: ['**/*.js'],
      coverageThreshold: {
        global: {
          lines: 90,
        },
      },
    },
  };

  const files = {
    '__tests__/a.test.js': `
      const a = require('../a.js');
      test('a', () => expect(a()).toBe(1));
    `,
    '__tests__/b.test.js': `
      const b = require('../b.js');
      test('b', () => expect(b()).toBe(2));
    `,
    'a.js': 'module.exports = () => 1;',
    'b.js': 'module.exports = () => 2;',
    'package.json': JSON.stringify(pkgJson, null, 2),
  };

  test('does not check the threshold when running one shard of several', () => {
    writeFiles(DIR, files);

    const {stderr, exitCode} = runJest(
      DIR,
      ['--coverage', '--ci=false', '--shard=1/2'],
      {stripAnsi: true},
    );

    // Every file the shard did not run is reported at zero, so the threshold
    // would otherwise be judged against coverage the run never set out to
    // collect.
    expect(exitCode).toBe(0);
    expect(stderr).toContain(
      'Coverage thresholds are not checked when running a shard',
    );
    expect(stderr).toContain('shard 1/2');
    expect(stderr).not.toContain('does not meet "global" threshold');
  });

  test('checks the threshold when the run is a single shard', () => {
    writeFiles(DIR, files);

    // `--shard=1/1` runs every test file, so the coverage is the whole
    // project's and the threshold means what it usually means.
    const {stderr, exitCode} = runJest(
      DIR,
      ['--coverage', '--ci=false', '--shard=1/1'],
      {stripAnsi: true},
    );

    expect(exitCode).toBe(0);
    expect(stderr).not.toContain(
      'Coverage thresholds are not checked when running a shard',
    );
  });

  test('checks the threshold on a single shard that misses it', () => {
    writeFiles(DIR, {
      ...files,
      // Nothing requires this, so a complete run is under the threshold and
      // must still fail - the skip is about sharding, not about coverage.
      'uncovered.js': `
        module.exports = () => {
          return 1 + 2;
        };
      `,
    });

    const {stderr, exitCode} = runJest(
      DIR,
      ['--coverage', '--ci=false', '--shard=1/1'],
      {stripAnsi: true},
    );

    expect(exitCode).toBe(1);
    expect(stderr).toContain('threshold');
  });
});
