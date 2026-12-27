/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type {SCMAdapter} from '../types';

const mockRunCommand = jest.fn<typeof import('../runCommand').default>();
jest.mock('../runCommand', () => ({
  __esModule: true,
  default: mockRunCommand,
}));

let sl: SCMAdapter;

// Runs a script in place of `sl`.
const useScript = (script: string) => {
  const {default: runCommand} =
    jest.requireActual<typeof import('../runCommand')>('../runCommand');
  mockRunCommand.mockImplementation((_command, _args, options) =>
    runCommand(process.execPath, ['-e', script], options),
  );
};

beforeEach(() => {
  jest.resetModules();
  mockRunCommand.mockReset();
  sl = (require('../sl') as typeof import('../sl')).default;
});

test('returns the root that Sapling prints', async () => {
  useScript('console.log("/repo")');

  await expect(sl.getRoot(__dirname)).resolves.toBe('/repo');
  expect(mockRunCommand).toHaveBeenCalledWith(
    'sl',
    ['root'],
    expect.objectContaining({cwd: __dirname}),
  );
});

test('returns null outside of a repository', async () => {
  useScript('process.exitCode = 255');

  await expect(sl.getRoot(__dirname)).resolves.toBeNull();
});

test('stops the steam locomotive and does not start it again', async () => {
  useScript('process.stdout.write("\\u001B[1m"); setInterval(() => {}, 1000)');

  await expect(sl.getRoot(__dirname)).resolves.toBeNull();
  await expect(sl.getRoot(__dirname)).resolves.toBeNull();
  expect(mockRunCommand).toHaveBeenCalledTimes(1);
});
