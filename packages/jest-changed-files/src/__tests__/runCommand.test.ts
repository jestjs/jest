/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import runCommand from '../runCommand';

const runNode = (
  script: string,
  options: Parameters<typeof runCommand>[2] = {},
) => runCommand(process.execPath, ['-e', script], options);

test('returns the output without the last line break', async () => {
  await expect(runNode('console.log("a\\nb\\n")')).resolves.toBe('a\nb\n');
  await expect(runNode('process.stdout.write("a\\r\\n")')).resolves.toBe('a');
  await expect(runNode('process.stdout.write("a")')).resolves.toBe('a');
});

test('returns output that is larger than the default limit of Node', async () => {
  const output = await runNode('console.log("a".repeat(5_000_000))');

  expect(output).toHaveLength(5_000_000);
});

test('passes on the working directory and the environment', async () => {
  await expect(
    runNode('console.log(process.cwd(), process.env.JEST_RUN_COMMAND)', {
      cwd: __dirname,
      env: {...process.env, JEST_RUN_COMMAND: 'yes'},
    }),
  ).resolves.toBe(`${__dirname} yes`);
});

test('rejects with the error output if the command fails', async () => {
  await expect(
    runNode('console.error("fatal: no"); process.exitCode = 3'),
  ).rejects.toMatchObject({
    code: 3,
    message: expect.stringContaining('fatal: no'),
  });
});

test('rejects if the command does not exist', async () => {
  await expect(
    runCommand('jest-missing-command', [], {}),
  ).rejects.toMatchObject({code: 'ENOENT'});
});
