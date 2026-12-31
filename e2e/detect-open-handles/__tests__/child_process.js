/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

const {spawn} = require('child_process');

test('unrefs a live child process', () => {
  // Keep the child alive until Jest exits and closes its end of the IPC channel.
  const subprocess = spawn(process.execPath, ['-e', 'process.channel.ref()'], {
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  subprocess.channel.unref();
  subprocess.unref();
  expect(subprocess.connected).toBe(true);
});
