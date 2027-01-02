/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {tmpdir} from 'os';
import * as path from 'path';
import * as fs from 'graceful-fs';
import type {Frame} from 'jest-message-util';
import {saveInlineSnapshots} from '../InlineSnapshots';
import formatWithPrettier from '../formatWithPrettier';
import type {InlineSnapshot} from '../types';
import {processInlineSnapshotsWithBabel} from '../utils';

type FormatFunction = (input: unknown, options: object) => unknown;

const prettier = require('prettier') as typeof import('prettier');

// The Node version of prettier loads itself with `import()`, which does not work
// in a test. The standalone version formats the same way.
jest.mock('prettier', () => {
  const standalone = jest.requireActual<{
    __debug: Record<'formatAST' | 'parse', FormatFunction>;
    format: FormatFunction;
  }>('prettier/standalone');
  const plugins = ['babel', 'estree', 'flow', 'typescript'].map(name =>
    jest.requireActual(`prettier/plugins/${name}`),
  );
  const withPlugins =
    (fn: FormatFunction): FormatFunction =>
    (input, options) =>
      fn(input, {...options, plugins});

  return {
    __debug: {
      formatAST: withPlugins(standalone.__debug.formatAST),
      parse: withPlugins(standalone.__debug.parse),
    },
    format: withPlugins(standalone.format),
    getFileInfo: jest.fn(),
    resolveConfig: jest.fn(),
  };
});

beforeEach(() => {
  jest
    .mocked(prettier.getFileInfo)
    .mockReset()
    .mockResolvedValue({ignored: false, inferredParser: 'babel'});
  jest.mocked(prettier.resolveConfig).mockReset().mockResolvedValue(null);
});

let dir: string;
beforeEach(() => {
  dir = path.join(tmpdir(), `jest-inline-snapshot-test-${Date.now()}`);
  fs.mkdirSync(dir);
});

afterEach(() => {
  fs.rmSync(dir, {recursive: true});
});

// Does the work of `saveInlineSnapshots` for one file without a worker, which
// cannot load the source of this package.
const saveWithPrettier = async (snapshots: Array<InlineSnapshot>) => {
  const {file} = snapshots[0].frame;
  const {snapshotMatcherNames, sourceFileWithSnapshots} =
    processInlineSnapshotsWithBabel(snapshots, file, dir);

  fs.writeFileSync(
    file,
    await formatWithPrettier(
      'prettier',
      file,
      sourceFileWithSnapshots,
      snapshotMatcherNames,
    ),
  );
};

test('saveInlineSnapshots() replaces empty function call with a template literal', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(filename, 'expect(1).toMatchInlineSnapshot();\n');

  await saveWithPrettier([
    {
      frame: {column: 11, file: filename, line: 1} as Frame,
      snapshot: '1',
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    'expect(1).toMatchInlineSnapshot(`1`);\n',
  );
});

test('saveInlineSnapshots() without prettier leaves formatting outside of snapshots alone', () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    `${`
const a = [1,            2];
expect(a).toMatchInlineSnapshot(\`an out-of-date and also multi-line
snapshot\`);
expect(a).toMatchInlineSnapshot();
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
`.trim()}\n`,
  );

  saveInlineSnapshots(
    [2, 4, 5].map(line => ({
      frame: {column: 11, file: filename, line} as Frame,
      snapshot: '[1, 2]',
    })),
    dir,
    null,
  );

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    `const a = [1,            2];
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
`,
  );
});

test('saveInlineSnapshots() with bad prettier path leaves formatting outside of snapshots alone', () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    `${`
const a = [1,            2];
expect(a).toMatchInlineSnapshot(\`an out-of-date and also multi-line
snapshot\`);
expect(a).toMatchInlineSnapshot();
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
`.trim()}\n`,
  );

  saveInlineSnapshots(
    [2, 4, 5].map(line => ({
      frame: {column: 11, file: filename, line} as Frame,
      snapshot: '[1, 2]',
    })),
    dir,
    'bad-prettier',
  );

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    `const a = [1,            2];
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
`,
  );
});

test.each([['ts'], ['cts'], ['mts']])(
  'saveInlineSnapshots() can handle typescript without prettier - %s extension',
  extension => {
    const filename = path.join(dir, `my.test.${extension}`);
    fs.writeFileSync(
      filename,
      `${`
interface Foo {
  foo: string
}
const a: [Foo, Foo] = [{ foo: 'one' },            { foo: 'two' }];
expect(a).toMatchInlineSnapshot();
`.trim()}\n`,
    );

    saveInlineSnapshots(
      [
        {
          frame: {column: 11, file: filename, line: 5} as Frame,
          snapshot: "[{ foo: 'one' }, { foo: 'two' }]",
        },
      ],
      dir,
      null,
    );

    expect(fs.readFileSync(filename, 'utf8')).toBe(
      `${`
interface Foo {
  foo: string
}
const a: [Foo, Foo] = [{ foo: 'one' },            { foo: 'two' }];
expect(a).toMatchInlineSnapshot(\`[{ foo: 'one' }, { foo: 'two' }]\`);
`.trim()}\n`,
    );
  },
);

test('saveInlineSnapshots() can handle import attributes and top-level await without a babel config', () => {
  const filename = path.join(dir, 'my.test.mts');
  const source = (snapshot: string) => `
import data from './data.json' with {type: 'json'};
const more: object = await import('./more.json', {with: {type: 'json'}});
expect([data, more]).toMatchInlineSnapshot(${snapshot});
`;
  fs.writeFileSync(filename, source(''));

  saveInlineSnapshots(
    [
      {
        frame: {column: 22, file: filename, line: 4} as Frame,
        snapshot: '[{}, {}]',
      },
    ],
    dir,
    null,
  );

  expect(fs.readFileSync(filename, 'utf8')).toBe(source('`[{}, {}]`'));
});

test('saveInlineSnapshots() can handle tsx without prettier', () => {
  const filename = path.join(dir, 'my.test.tsx');
  fs.writeFileSync(
    filename,
    `${`
it('foos', async () => {
  const Foo = (props: { foo: string }) => <div>{props.foo}</div>;
  const a = await Foo({ foo: "hello" });
  expect(a).toMatchInlineSnapshot();
})
`.trim()}\n`,
  );

  saveInlineSnapshots(
    [
      {
        frame: {column: 13, file: filename, line: 4} as Frame,
        snapshot: '<div>hello</div>',
      },
    ],
    dir,
    null,
  );

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    `${`
it('foos', async () => {
  const Foo = (props: { foo: string }) => <div>{props.foo}</div>;
  const a = await Foo({ foo: "hello" });
  expect(a).toMatchInlineSnapshot(\`<div>hello</div>\`);
})
`.trim()}\n`,
  );
});

test('saveInlineSnapshots() can handle flow and jsx without prettier', () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    `${`
const Foo = (props: { foo: string }) => <div>{props.foo}</div>;
const a = Foo({ foo: "hello" });
expect(a).toMatchInlineSnapshot();
`.trim()}\n`,
  );
  fs.writeFileSync(
    path.join(dir, '.babelrc'),
    JSON.stringify({
      presets: [
        require.resolve('@babel/preset-flow'),
        require.resolve('@babel/preset-react'),
      ],
    }),
  );

  saveInlineSnapshots(
    [
      {
        frame: {column: 11, file: filename, line: 3} as Frame,
        snapshot: '<div>hello</div>',
      },
    ],
    dir,
    null,
  );

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    `${`
const Foo = (props: { foo: string }) => <div>{props.foo}</div>;
const a = Foo({ foo: "hello" });
expect(a).toMatchInlineSnapshot(\`<div>hello</div>\`);
`.trim()}\n`,
  );
});

test('saveInlineSnapshots() can use prettier to fix formatting for whole file', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    `${`
const a = [1,            2];
expect(a).toMatchInlineSnapshot(\`an out-of-date and also multi-line
snapshot\`);
expect(a).toMatchInlineSnapshot();
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
`.trim()}\n`,
  );

  await saveWithPrettier(
    [2, 4, 5].map(line => ({
      frame: {column: 11, file: filename, line} as Frame,
      snapshot: '[1, 2]',
    })),
  );

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    `const a = [1, 2];
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
expect(a).toMatchInlineSnapshot(\`[1, 2]\`);
`,
  );
});

test.each([['babel'], ['flow'], ['typescript']])(
  'saveInlineSnapshots() replaces existing template literal - %s parser',
  async parser => {
    const filename = path.join(dir, 'my.test.js');
    fs.writeFileSync(filename, 'expect(1).toMatchInlineSnapshot(`2`);\n');

    jest.mocked(prettier.resolveConfig).mockResolvedValue({parser});

    await saveWithPrettier([
      {
        frame: {column: 11, file: filename, line: 1} as Frame,
        snapshot: '1',
      },
    ]);

    expect(fs.readFileSync(filename, 'utf8')).toBe(
      'expect(1).toMatchInlineSnapshot(`1`);\n',
    );
  },
);

test('saveInlineSnapshots() replaces existing template literal with property matchers', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(filename, 'expect(1).toMatchInlineSnapshot({}, `2`);\n');

  await saveWithPrettier([
    {
      frame: {column: 11, file: filename, line: 1} as Frame,
      snapshot: '1',
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    'expect(1).toMatchInlineSnapshot({}, `1`);\n',
  );
});

test.each([true, false])(
  'saveInlineSnapshots() creates template literal with property matchers (prettier: %p)',
  async withPrettier => {
    const filename = path.join(dir, 'my.test.js');
    fs.writeFileSync(filename, 'expect(1).toMatchInlineSnapshot({});\n');

    const snapshots = [
      {
        frame: {column: 11, file: filename, line: 1} as Frame,
        snapshot: '1',
      },
    ];

    if (withPrettier) {
      await saveWithPrettier(snapshots);
    } else {
      saveInlineSnapshots(snapshots, dir, null);
    }

    expect(fs.readFileSync(filename, 'utf8')).toBe(
      'expect(1).toMatchInlineSnapshot({}, `1`);\n',
    );
  },
);

test('saveInlineSnapshots() throws if frame does not match', () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(filename, 'expect(1).toMatchInlineSnapshot();\n');

  const save = () =>
    saveInlineSnapshots(
      [
        {
          frame: {
            column: 2 /* incorrect */,
            file: filename,
            line: 1,
          } as Frame,
          snapshot: '1',
        },
      ],
      dir,
      null,
    );

  expect(save).toThrow(/Couldn't locate all inline snapshots./);
});

test('saveInlineSnapshots() throws if multiple calls to to the same location', () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(filename, 'expect(1).toMatchInlineSnapshot();\n');

  const frame = {column: 11, file: filename, line: 1} as Frame;
  const save = () =>
    saveInlineSnapshots(
      [
        {frame, snapshot: '1'},
        {frame, snapshot: '2'},
      ],
      dir,
      null,
    );

  expect(save).toThrow(
    /Multiple inline snapshots for the same call are not supported./,
  );
});

test('saveInlineSnapshots() uses escaped backticks', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(filename, 'expect("`").toMatchInlineSnapshot();\n');

  const frame = {column: 13, file: filename, line: 1} as Frame;
  await saveWithPrettier([{frame, snapshot: '`'}]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    'expect("`").toMatchInlineSnapshot(`\\``);\n',
  );
});

test('saveInlineSnapshots() works with non-literals in expect call', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(filename, "expect({a: 'a'}).toMatchInlineSnapshot();\n");
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 18, file: filename, line: 1} as Frame,
      snapshot: "{a: 'a'}",
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    "expect({a: 'a'}).toMatchInlineSnapshot(`{a: 'a'}`);\n",
  );
});

test('saveInlineSnapshots() indents multi-line snapshots with spaces', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    "it('is a test', () => {\n" +
      "  expect({a: 'a'}).toMatchInlineSnapshot();\n" +
      '});\n',
  );
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 20, file: filename, line: 2} as Frame,
      snapshot: "\nObject {\n  a: 'a'\n}\n",
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    "it('is a test', () => {\n" +
      "  expect({a: 'a'}).toMatchInlineSnapshot(`\n" +
      '    Object {\n' +
      "      a: 'a'\n" +
      '    }\n' +
      '  `);\n' +
      '});\n',
  );
});

test('saveInlineSnapshots() does not re-indent error snapshots', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    "it('is an error test', () => {\n" +
      '  expect(() => {\n' +
      "    throw new Error(['a', 'b'].join('\\n'));\n" +
      '  }).toThrowErrorMatchingInlineSnapshot(`\n' +
      '    "a\n' +
      '    b"\n' +
      '  `);\n' +
      '});\n' +
      "it('is another test', () => {\n" +
      "  expect({a: 'a'}).toMatchInlineSnapshot();\n" +
      '});\n',
  );
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 20, file: filename, line: 10} as Frame,
      snapshot: "\nObject {\n  a: 'a'\n}\n",
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    "it('is an error test', () => {\n" +
      '  expect(() => {\n' +
      "    throw new Error(['a', 'b'].join('\\n'));\n" +
      '  }).toThrowErrorMatchingInlineSnapshot(`\n' +
      '    "a\n' +
      '    b"\n' +
      '  `);\n' +
      '});\n' +
      "it('is another test', () => {\n" +
      "  expect({a: 'a'}).toMatchInlineSnapshot(`\n" +
      '    Object {\n' +
      "      a: 'a'\n" +
      '    }\n' +
      '  `);\n' +
      '});\n',
  );
});

test('saveInlineSnapshots() does not re-indent already indented snapshots', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    "it('is a test', () => {\n" +
      "  expect({a: 'a'}).toMatchInlineSnapshot();\n" +
      '});\n' +
      "it('is a another test', () => {\n" +
      "  expect({b: 'b'}).toMatchInlineSnapshot(`\n" +
      '    Object {\n' +
      "      b: 'b'\n" +
      '    }\n' +
      '  `);\n' +
      '});\n',
  );
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 20, file: filename, line: 2} as Frame,
      snapshot: "\nObject {\n  a: 'a'\n}\n",
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    "it('is a test', () => {\n" +
      "  expect({a: 'a'}).toMatchInlineSnapshot(`\n" +
      '    Object {\n' +
      "      a: 'a'\n" +
      '    }\n' +
      '  `);\n' +
      '});\n' +
      "it('is a another test', () => {\n" +
      "  expect({b: 'b'}).toMatchInlineSnapshot(`\n" +
      '    Object {\n' +
      "      b: 'b'\n" +
      '    }\n' +
      '  `);\n' +
      '});\n',
  );
});

test('saveInlineSnapshots() indents multi-line snapshots with tabs', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    "it('is a test', () => {\n" +
      "  expect({a: 'a'}).toMatchInlineSnapshot();\n" +
      '});\n',
  );
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
    useTabs: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 20, file: filename, line: 2} as Frame,
      snapshot: "\nObject {\n  a: 'a'\n}\n",
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    "it('is a test', () => {\n" +
      "\texpect({a: 'a'}).toMatchInlineSnapshot(`\n" +
      '\t\tObject {\n' +
      "\t\t  a: 'a'\n" +
      '\t\t}\n' +
      '\t`);\n' +
      '});\n',
  );
});

test('saveInlineSnapshots() leaves a snapshot that Jest 30 indented by 1 space', async () => {
  const filename = path.join(dir, 'my.test.js');
  const oldSnapshot =
    "  expect({a: 'a'}).toMatchInlineSnapshot(`\n" +
    '   {\n' +
    '     "a": "a",\n' +
    '   }\n' +
    '  `);\n';
  fs.writeFileSync(
    filename,
    `it('is a test', () => {\n${oldSnapshot}  expect('b').toMatchInlineSnapshot();\n  expect('c').toMatchInlineSnapshot();\n});\nexpect('d').toMatchInlineSnapshot();\n`,
  );
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 15, file: filename, line: 7} as Frame,
      snapshot: '\n{\n  "b": "b",\n}\n',
    },
    {
      // Only looks like an old one, because its text starts with spaces.
      frame: {column: 15, file: filename, line: 8} as Frame,
      snapshot: '\n   c\nc\n',
    },
    {
      frame: {column: 13, file: filename, line: 10} as Frame,
      snapshot: '\n d\nd\n',
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    `it('is a test', () => {\n${oldSnapshot}` +
      "  expect('b').toMatchInlineSnapshot(`\n" +
      '    {\n' +
      '      "b": "b",\n' +
      '    }\n' +
      '  `);\n' +
      "  expect('c').toMatchInlineSnapshot(`\n" +
      '       c\n' +
      '    c\n' +
      '  `);\n' +
      '});\n' +
      "expect('d').toMatchInlineSnapshot(`\n" +
      '   d\n' +
      '  d\n' +
      '`);\n',
  );
});

test('saveInlineSnapshots() indents snapshots after prettier reformats', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    "it('is a test', () => expect({a: 'a'}).toMatchInlineSnapshot());\n",
  );
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 40, file: filename, line: 1} as Frame,
      snapshot: "\nObject {\n  a: 'a'\n}\n",
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    "it('is a test', () =>\n" +
      "  expect({a: 'a'}).toMatchInlineSnapshot(`\n" +
      '    Object {\n' +
      "      a: 'a'\n" +
      '    }\n' +
      '  `));\n',
  );
});

test('saveInlineSnapshots() does not indent empty lines', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    "it('is a test', () => expect(`hello\n\nworld`).toMatchInlineSnapshot());\n",
  );
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 9, file: filename, line: 3} as Frame,
      snapshot: '\nhello\n\nworld\n',
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    "it('is a test', () =>\n" +
      '  expect(`hello\n\nworld`).toMatchInlineSnapshot(`\n' +
      '    hello\n' +
      '\n' +
      '    world\n' +
      '  `));\n',
  );
});

test('saveInlineSnapshots() indents awaited snapshots with spaces', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    "it('is a test', async () => {\n" +
      "  const a = Promise.resolve({a: 'a'});\n" +
      '  await expect(a).resolves.toMatchInlineSnapshot();\n' +
      '});\n',
  );
  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    bracketSpacing: false,
    singleQuote: true,
  });

  await saveWithPrettier([
    {
      frame: {column: 28, file: filename, line: 3} as Frame,
      snapshot: "\nObject {\n  a: 'a'\n}\n",
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    "it('is a test', async () => {\n" +
      "  const a = Promise.resolve({a: 'a'});\n" +
      '  await expect(a).resolves.toMatchInlineSnapshot(`\n' +
      '    Object {\n' +
      "      a: 'a'\n" +
      '    }\n' +
      '  `);\n' +
      '});\n',
  );
});

test('saveInlineSnapshots() prioritize parser from project/editor configuration', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(
    filename,
    'const foo = {\n' +
      '  "1": "Some value",\n' +
      '};\n' +
      'test("something", () => {\n' +
      '  expect("a").toMatchInlineSnapshot();\n' +
      '});\n',
  );

  jest.mocked(prettier.resolveConfig).mockResolvedValue({
    parser: 'flow',
  });

  await saveWithPrettier([
    {
      frame: {column: 15, file: filename, line: 5} as Frame,
      snapshot: 'a',
    },
  ]);

  expect(prettier.getFileInfo).not.toHaveBeenCalled();
  expect(fs.readFileSync(filename, 'utf8')).toBe(
    'const foo = {\n' +
      '  "1": "Some value",\n' +
      '};\n' +
      'test("something", () => {\n' +
      '  expect("a").toMatchInlineSnapshot(`a`);\n' +
      '});\n',
  );
});

test('saveInlineSnapshots() replaces string literal, not just template literal', async () => {
  const filename = path.join(dir, 'my.test.js');
  fs.writeFileSync(filename, 'expect("a").toMatchInlineSnapshot("b");\n');

  await saveWithPrettier([
    {
      frame: {column: 13, file: filename, line: 1} as Frame,
      snapshot: 'a',
    },
  ]);

  expect(fs.readFileSync(filename, 'utf8')).toBe(
    'expect("a").toMatchInlineSnapshot(`a`);\n',
  );
});

test('saveInlineSnapshots() throws if the installed prettier is too old', () => {
  const filename = path.join(dir, 'my.test.js');
  const source = 'expect(1).toMatchInlineSnapshot();\n';
  const oldPrettier = path.join(dir, 'old-prettier.js');
  fs.writeFileSync(filename, source);
  fs.writeFileSync(oldPrettier, "module.exports = {version: '2.8.8'};\n");

  expect(() =>
    saveInlineSnapshots(
      [
        {
          frame: {column: 11, file: filename, line: 1} as Frame,
          snapshot: '1',
        },
      ],
      dir,
      oldPrettier,
    ),
  ).toThrow('needs Prettier 3 or later, but found 2.8.8');
  expect(fs.readFileSync(filename, 'utf8')).toBe(source);
});

test('saveInlineSnapshots() passes on an error that prettier throws', () => {
  const brokenPrettier = path.join(dir, 'broken-prettier.js');
  fs.writeFileSync(brokenPrettier, "throw new Error('broken');\n");

  expect(() => saveInlineSnapshots([], dir, brokenPrettier)).toThrow('broken');
});

test('formatWithPrettier() throws if prettier has no parser for the file', async () => {
  jest
    .mocked(prettier.getFileInfo)
    .mockResolvedValue({ignored: false, inferredParser: null});

  await expect(
    formatWithPrettier('prettier', path.join(dir, 'my.unknown'), '', []),
  ).rejects.toThrow('Could not infer Prettier parser');
});

test('formatWithPrettier() uses the prettier of each project', async () => {
  const createPrettier = (name: string) => {
    const prettierPath = path.join(dir, `${name}.js`);
    fs.writeFileSync(
      prettierPath,
      `module.exports = {
        __debug: {
          formatAST: async () => ({formatted: '${name}'}),
          parse: async text => ({ast: {type: 'File'}, text}),
        },
        format: async text => text,
        resolveConfig: async () => ({parser: 'babel'}),
      };`,
    );
    return prettierPath;
  };
  const format = (prettierPath: string) =>
    formatWithPrettier(prettierPath, path.join(dir, 'my.test.js'), '', []);
  const first = createPrettier('first');
  const second = createPrettier('second');

  await expect(format(first)).resolves.toBe('first');
  await expect(format(second)).resolves.toBe('second');
  await expect(format(first)).resolves.toBe('first');
});
