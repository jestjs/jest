/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {EventEmitter} from 'events';
import {PassThrough, type Stream} from 'stream';
import getStream from 'get-stream';
import {
  CHILD_MESSAGE_CALL,
  CHILD_MESSAGE_END,
  CHILD_MESSAGE_INITIALIZE,
  CHILD_MESSAGE_MEM_USAGE,
  type ChildMessage,
  type ChildMessageCall,
  PARENT_MESSAGE_CLIENT_ERROR,
  PARENT_MESSAGE_CUSTOM,
  PARENT_MESSAGE_MEM_USAGE,
  PARENT_MESSAGE_OK,
  type WorkerOptions,
  WorkerStates,
} from '../../types';

jest.useFakeTimers();

jest.mock('child_process');

// `supports-color` looks at `process.argv` (e.g. `--color`) and the terminal,
// so control it here to keep the forked env independent of how Jest is run.
const mockSupportsColor: {stdout: false | {level: number}} = {stdout: false};
jest.mock('supports-color', () => mockSupportsColor);

let Worker: typeof import('../ChildProcessWorker').default;
let childProcess: typeof import('child_process');
let forkInterface: ReturnType<typeof childProcess.fork>;
let originalExecArgv: typeof process.execArgv;
let originalForceColor: string | undefined;

const totalmem = jest.spyOn(require('os') as typeof import('os'), 'totalmem');

class MockedForkInterface extends EventEmitter {
  connected = true;
  kill = jest.fn();
  send = jest.fn();
  stderr = new PassThrough();
  stdout = new PassThrough();
}

beforeEach(() => {
  originalForceColor = process.env.FORCE_COLOR;
  delete process.env.FORCE_COLOR;

  originalExecArgv = process.execArgv;

  childProcess = require('child_process') as typeof import('child_process');
  jest.mocked(childProcess.fork).mockImplementation(() => {
    forkInterface = new MockedForkInterface() as unknown as ReturnType<
      typeof childProcess.fork
    >;

    return forkInterface;
  });

  totalmem.mockReset();

  Worker = (
    require('../ChildProcessWorker') as typeof import('../ChildProcessWorker')
  ).default;
});

afterEach(() => {
  mockSupportsColor.stdout = false;
  jest.resetModules();
  process.execArgv = originalExecArgv;
  process.env.FORCE_COLOR = originalForceColor;
});

it('passes fork options down to child_process.fork, adding the defaults', () => {
  const child = require.resolve('../processChild');

  process.execArgv = ['--inspect', '-p'];

  // eslint-disable-next-line no-new
  new Worker({
    forkOptions: {
      cwd: '/tmp',
      execPath: 'hello',
    },
    maxRetries: 3,
    workerId: Number(process.env.JEST_WORKER_ID) - 1,
    workerPath: '/tmp/foo/bar/baz.js',
  } as WorkerOptions);

  expect(jest.mocked(childProcess.fork).mock.calls[0][0]).toBe(child);
  expect(jest.mocked(childProcess.fork).mock.calls[0][2]).toEqual({
    cwd: '/tmp', // Overridden default option.
    env: process.env, // Default option.
    execArgv: ['-p'], // Filtered option.
    execPath: 'hello', // Added option.
    serialization: 'advanced', // Default option.
    silent: true, // Default option.
  });
});

it('sets FORCE_COLOR in the child env when stdout supports color', () => {
  mockSupportsColor.stdout = {level: 1};

  // eslint-disable-next-line no-new
  new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerId: 0,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  expect(jest.mocked(childProcess.fork).mock.calls[0][2]).toMatchObject({
    env: {FORCE_COLOR: '1'},
  });
});

it.each([
  ['0', '0'],
  ['2', '2'],
  ['3', '3'],
  // Turns colors on for `chalk`, but not for `picocolors`.
  ['', '1'],
])(
  'with FORCE_COLOR=%j in the parent, sets it to %j in the child env',
  (level, expected) => {
    mockSupportsColor.stdout = {level: 1};
    process.env.FORCE_COLOR = level;

    // eslint-disable-next-line no-new
    new Worker({
      forkOptions: {},
      maxRetries: 3,
      workerId: 0,
      workerPath: '/tmp/foo',
    } as WorkerOptions);

    expect(jest.mocked(childProcess.fork).mock.calls[0][2]).toMatchObject({
      env: {FORCE_COLOR: expected},
    });
  },
);

it('passes workerId to the child process and assign it to 1-indexed env.JEST_WORKER_ID', () => {
  // eslint-disable-next-line no-new
  new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerId: 2,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  expect(jest.mocked(childProcess.fork).mock.calls[0][2]).toMatchObject({
    env: {JEST_WORKER_ID: '3'},
  });
});

it('initializes the child process with the given workerPath', () => {
  // eslint-disable-next-line no-new
  new Worker({
    forkOptions: {},
    maxRetries: 3,
    setupArgs: ['foo', 'bar'],
    workerPath: '/tmp/foo/bar/baz.js',
  } as WorkerOptions);

  expect(jest.mocked(forkInterface.send).mock.calls[0][0]).toEqual([
    CHILD_MESSAGE_INITIALIZE,
    false,
    '/tmp/foo/bar/baz.js',
    ['foo', 'bar'],
  ]);
});

it('stops initializing the worker after the amount of retries is exceeded', () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo/bar/baz.js',
  } as WorkerOptions);

  const request: ChildMessageCall = [CHILD_MESSAGE_CALL, false, 'foo', []];
  const onProcessStart = jest.fn();
  const onProcessEnd = jest.fn();

  worker.send(request, onProcessStart, onProcessEnd, () => {});

  // We fail four times (initial + three retries).
  forkInterface.emit('exit', 1);
  forkInterface.emit('exit', 1);
  forkInterface.emit('exit', 1);
  forkInterface.emit('exit', 1);

  expect(childProcess.fork).toHaveBeenCalledTimes(5);
  expect(onProcessStart).toHaveBeenCalledWith(worker);
  expect(onProcessEnd).toHaveBeenCalledTimes(1);
  expect(onProcessEnd.mock.calls[0][0]).toBeInstanceOf(Error);
  expect(onProcessEnd.mock.calls[0][0]).toMatchObject({
    type: 'WorkerError',
  });
  expect(onProcessEnd.mock.calls[0][1]).toBeNull();
});

it('provides stdout and stderr from the child processes', async () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  const stdout = worker.getStdout()!;
  const stderr = worker.getStderr()!;

  (forkInterface.stdout as PassThrough).end('Hello ', 'utf8');
  (forkInterface.stderr as PassThrough).end('Jest ', 'utf8');
  forkInterface.emit('exit', 1);
  (forkInterface.stdout as PassThrough).end('World!', 'utf8');
  (forkInterface.stderr as PassThrough).end('Workers!', 'utf8');
  forkInterface.emit('exit', 0);

  await expect(getStream(stdout as unknown as Stream)).resolves.toBe(
    'Hello World!',
  );
  await expect(getStream(stderr as unknown as Stream)).resolves.toBe(
    'Jest Workers!',
  );
});

it('sends the task to the child process', () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    setupArgs: [],
    workerPath: '/tmp/foo',
  } as unknown as WorkerOptions);

  const request: ChildMessage = [CHILD_MESSAGE_CALL, false, 'foo', []];

  worker.send(
    request,
    () => {},
    () => {},
    () => {},
  );

  // Skipping call "0" because it corresponds to the "initialize" one.
  expect(jest.mocked(forkInterface.send).mock.calls[1][0]).toEqual(request);
});

it('resends the task to the child process after a retry', () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo/bar/baz.js',
  } as WorkerOptions);

  const request: ChildMessage = [CHILD_MESSAGE_CALL, false, 'foo', []];

  worker.send(
    request,
    () => {},
    () => {},
    () => {},
  );

  // Skipping call "0" because it corresponds to the "initialize" one.
  expect(jest.mocked(forkInterface.send).mock.calls[1][0]).toEqual(request);

  const previousForkInterface = forkInterface;
  forkInterface.emit('exit', 1);

  expect(forkInterface).not.toBe(previousForkInterface);

  // Skipping call "0" because it corresponds to the "initialize" one.
  expect(jest.mocked(forkInterface.send).mock.calls[1][0]).toEqual(request);
});

it('calls the onProcessStart method synchronously if the queue is empty', () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  const onProcessStart = jest.fn();
  const onProcessEnd = jest.fn();

  worker.send(
    [CHILD_MESSAGE_CALL, false, 'foo', []],
    onProcessStart,
    onProcessEnd,
    () => {},
  );

  // Only onProcessStart has been called
  expect(onProcessStart).toHaveBeenCalledTimes(1);
  expect(onProcessEnd).not.toHaveBeenCalled();

  // then first call replies...
  forkInterface.emit('message', [PARENT_MESSAGE_OK]);

  expect(onProcessEnd).toHaveBeenCalledTimes(1);
});

it('can send multiple messages to parent', () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  const onProcessStart = jest.fn();
  const onProcessEnd = jest.fn();
  const onCustomMessage = jest.fn();

  worker.send(
    [CHILD_MESSAGE_CALL, false, 'foo', []],
    onProcessStart,
    onProcessEnd,
    onCustomMessage,
  );

  // Only onProcessStart has been called
  expect(onProcessStart).toHaveBeenCalledTimes(1);
  expect(onProcessEnd).not.toHaveBeenCalled();
  expect(onCustomMessage).not.toHaveBeenCalled();

  // then first call replies...
  forkInterface.emit('message', [
    PARENT_MESSAGE_CUSTOM,
    {message: 'foo bar', otherKey: 1},
  ]);

  expect(onProcessEnd).not.toHaveBeenCalled();
  expect(onCustomMessage).toHaveBeenCalledTimes(1);
  expect(onCustomMessage).toHaveBeenCalledWith({
    message: 'foo bar',
    otherKey: 1,
  });
});

it('creates error instances for known errors', () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  const callback1 = jest.fn();
  const callback2 = jest.fn();
  const callback3 = jest.fn();

  // Testing a generic ECMAScript error.
  worker.send(
    [CHILD_MESSAGE_CALL, false, 'method', []],
    () => {},
    callback1,
    () => {},
  );

  forkInterface.emit('message', [
    PARENT_MESSAGE_CLIENT_ERROR,
    'TypeError',
    'bar',
    'TypeError: bar',
    {},
  ]);

  expect(callback1.mock.calls[0][0]).toBeInstanceOf(TypeError);
  expect(callback1.mock.calls[0][0]).toMatchObject({
    message: 'bar',
    stack: 'TypeError: bar',
    type: 'TypeError',
  });

  // Testing a custom error.
  worker.send(
    [CHILD_MESSAGE_CALL, false, 'method', []],
    () => {},
    callback2,
    () => {},
  );

  forkInterface.emit('message', [
    PARENT_MESSAGE_CLIENT_ERROR,
    'RandomCustomError',
    'bar',
    'RandomCustomError: bar',
    {qux: 'extra property'},
  ]);

  expect(callback2.mock.calls[0][0]).toBeInstanceOf(Error);
  expect(callback2.mock.calls[0][0]).toMatchObject({
    message: 'bar',
    qux: 'extra property',
    stack: 'RandomCustomError: bar',
    type: 'RandomCustomError',
  });

  // Testing a non-object throw.
  worker.send(
    [CHILD_MESSAGE_CALL, false, 'method', []],
    () => {},
    callback3,
    () => {},
  );

  forkInterface.emit('message', [
    PARENT_MESSAGE_CLIENT_ERROR,
    'Number',
    null,
    null,
    412,
  ]);

  expect(callback3.mock.calls[0][0]).toBe(412);
});

it('does not throw when the child process returns a strange message', () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  worker.send(
    [CHILD_MESSAGE_CALL, false, 'method', []],
    () => {},
    () => {},
    () => {},
  );

  // Type 27 does not exist.
  forkInterface.emit('message', [27]);

  forkInterface.emit('message', 'test');
  forkInterface.emit('message', {foo: 'bar'});
  forkInterface.emit('message', 0);
  forkInterface.emit('message', null);
  forkInterface.emit('message', Symbol('test'));
  forkInterface.emit('message', true);
});

it('does not restart the child if it cleanly exited', () => {
  // eslint-disable-next-line no-new
  new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  expect(childProcess.fork).toHaveBeenCalledTimes(1);
  forkInterface.emit('exit', 0);
  expect(childProcess.fork).toHaveBeenCalledTimes(1);
});

it('resolves waitForExit() after the child process cleanly exited', async () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  expect(childProcess.fork).toHaveBeenCalledTimes(1);
  forkInterface.emit('exit', 0);
  await worker.waitForExit(); // should not timeout
});

it('restarts the child when the child process dies', () => {
  // eslint-disable-next-line no-new
  new Worker({
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  expect(childProcess.fork).toHaveBeenCalledTimes(1);
  forkInterface.emit('exit', 1);
  expect(childProcess.fork).toHaveBeenCalledTimes(2);
});

it('when out of memory occurs the worker is killed and exits', async () => {
  const worker = new Worker({
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  expect(childProcess.fork).toHaveBeenCalledTimes(1);

  const onProcessStart = jest.fn();
  const onProcessEnd = jest.fn();
  const onCustomMessage = jest.fn();

  worker.send(
    [CHILD_MESSAGE_CALL, false, 'foo', []],
    onProcessStart,
    onProcessEnd,
    onCustomMessage,
  );

  // Only onProcessStart has been called
  expect(onProcessStart).toHaveBeenCalledTimes(1);
  expect(onProcessEnd).not.toHaveBeenCalled();
  expect(onCustomMessage).not.toHaveBeenCalled();

  // Splitting the emit into 2 to check concat is happening.
  forkInterface.stderr!.emit(
    'data',
    `<--- Last few GCs --->

  [20048:0x7fa356200000]      349 ms: Mark-sweep (reduce) 49.2 (80.6) -> 49.0 (51.6) MB, 6.8 / 0.0 ms  (+ 59.5 ms in 35 steps since start of marking, biggest step 2.3 ms, walltime since start of marking 68 ms) (average mu = 0.679, current mu = 0.679) finali[20048:0x7fa356200000]      418 ms: Mark-sweep 50.0 (51.6) -> 49.9 (55.6) MB, 67.8 / 0.0 ms  (average mu = 0.512, current mu = 0.004) allocation failure scavenge might not succeed


  <--- JS stacktrace --->

  FATAL ERROR: Reached heap limit Allocation failed - JavaScript he`,
  );

  forkInterface.stderr!.emit(
    'data',
    `ap out of memory
   1: 0x10da153a5 node::Abort() (.cold.1) [/Users/paul/.nvm/versions/node/v16.10.0/bin/node]
   2: 0x10c6f09b9 node::Abort() [/Users/paul/.nvm/versions/node/v16.10.0/bin/node]`,
  );
  forkInterface.stderr!.emit('end');

  forkInterface.emit('exit', null, 'SIGABRT');

  // We don't want it to try and restart.
  expect(childProcess.fork).toHaveBeenCalledTimes(1);
  expect(onProcessEnd).toHaveBeenCalledTimes(1);
  expect(onProcessEnd).toHaveBeenCalledWith(
    new Error('Jest worker ran out of memory and crashed'),
    null,
  );

  // It should not hang
  await worker.waitForExit();
});

it('detects an out of memory marker that arrives one byte at a time', () => {
  const worker = new Worker({workerPath: '/tmp/foo'} as WorkerOptions);

  const output = `${'a'.repeat(100)}heap out of memory`;
  for (const character of output) {
    expect(worker.state).toBe(WorkerStates.OK);
    forkInterface.stderr!.emit('data', Buffer.from(character));
  }

  expect(worker.state).not.toBe(WorkerStates.OK);
  expect(forkInterface.kill).toHaveBeenCalled();
});

it('sends SIGTERM when forceExit() is called', async () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  worker.forceExit();
  expect(jest.mocked(forkInterface.kill).mock.calls).toEqual([['SIGTERM']]);
});

it('sends SIGKILL some time after SIGTERM', async () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  worker.forceExit();
  jest.runAllTimers();
  expect(jest.mocked(forkInterface.kill).mock.calls).toEqual([
    ['SIGTERM'],
    ['SIGKILL'],
  ]);
});

it('does not send SIGKILL if SIGTERM exited the process', async () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  worker.forceExit();
  forkInterface.emit('exit', 143 /* SIGTERM exit code */);
  await Promise.resolve();

  jest.runAllTimers();
  expect(jest.mocked(forkInterface.kill).mock.calls).toEqual([['SIGTERM']]);
});

it('leaves no SIGKILL timer behind when a memory restart exits the process', () => {
  const worker = new Worker({
    forkOptions: {},
    idleMemoryLimit: 1000,
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);
  const oldChild = forkInterface;

  worker.checkMemoryUsage();
  oldChild.emit('message', [PARENT_MESSAGE_MEM_USAGE, 2000]);
  expect(jest.getTimerCount()).toBe(1);

  oldChild.emit('exit', null, 'SIGTERM');
  expect(jest.getTimerCount()).toBe(0);
});

it('leaves no SIGKILL timer behind when the process has already exited', () => {
  const worker = new Worker({
    forkOptions: {},
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  Object.assign(forkInterface, {exitCode: 0});
  forkInterface.emit('exit', 0, null);
  worker.forceExit();

  expect(jest.getTimerCount()).toBe(0);
});

it('should check for memory limits and not restart if under percentage limit', async () => {
  const memoryConfig = {
    limit: 0.2,
    processHeap: 2500,
    totalMem: 16_000,
  };

  const worker = new Worker({
    forkOptions: {},
    idleMemoryLimit: memoryConfig.limit,
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  const onProcessStart = jest.fn();
  const onProcessEnd = jest.fn();
  const onCustomMessage = jest.fn();

  worker.send(
    [CHILD_MESSAGE_CALL, false, 'foo', []],
    onProcessStart,
    onProcessEnd,
    onCustomMessage,
  );

  // Only onProcessStart has been called
  expect(onProcessStart).toHaveBeenCalledTimes(1);
  expect(onProcessEnd).not.toHaveBeenCalled();
  expect(onCustomMessage).not.toHaveBeenCalled();

  // then first call replies...
  forkInterface.emit('message', [PARENT_MESSAGE_OK]);

  expect(onProcessEnd).toHaveBeenCalledTimes(1);

  // This is the initialization call.
  expect(jest.mocked(forkInterface.send).mock.calls[0][0]).toEqual([
    CHILD_MESSAGE_INITIALIZE,
    false,
    '/tmp/foo',
    undefined,
  ]);

  // This is the child message
  expect(jest.mocked(forkInterface.send).mock.calls[1][0]).toEqual([
    CHILD_MESSAGE_CALL,
    false,
    'foo',
    [],
  ]);

  // This is the subsequent call to get memory usage
  expect(jest.mocked(forkInterface.send).mock.calls[2][0]).toEqual([
    CHILD_MESSAGE_MEM_USAGE,
  ]);

  totalmem.mockReturnValue(memoryConfig.totalMem);

  forkInterface.emit('message', [
    PARENT_MESSAGE_MEM_USAGE,
    memoryConfig.processHeap,
  ]);

  expect(totalmem).toHaveBeenCalledTimes(1);
  expect(forkInterface.kill).not.toHaveBeenCalled();
});

it('should check for memory limits and not restart if under absolute limit', async () => {
  const memoryConfig = {
    limit: 2600,
    processHeap: 2500,
    totalMem: 16_000,
  };

  const worker = new Worker({
    forkOptions: {},
    idleMemoryLimit: memoryConfig.limit,
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  worker.checkMemoryUsage();

  totalmem.mockReturnValue(memoryConfig.totalMem);

  forkInterface.emit('message', [
    PARENT_MESSAGE_MEM_USAGE,
    memoryConfig.processHeap,
  ]);

  expect(totalmem).not.toHaveBeenCalled();
  expect(forkInterface.kill).not.toHaveBeenCalled();
});

it('should check for memory limits and restart if above percentage limit', async () => {
  const memoryConfig = {
    limit: 0.01,
    processHeap: 2500,
    totalMem: 16_000,
  };

  const worker = new Worker({
    forkOptions: {},
    idleMemoryLimit: memoryConfig.limit,
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  worker.checkMemoryUsage();

  totalmem.mockReturnValue(memoryConfig.totalMem);

  forkInterface.emit('message', [
    PARENT_MESSAGE_MEM_USAGE,
    memoryConfig.processHeap,
  ]);

  expect(totalmem).toHaveBeenCalledTimes(1);
  expect(forkInterface.kill).toHaveBeenCalledTimes(1);
});

it('should check for memory limits and restart if above absolute limit', async () => {
  const memoryConfig = {
    limit: 2000,
    processHeap: 2500,
    totalMem: 16_000,
  };

  const worker = new Worker({
    forkOptions: {},
    idleMemoryLimit: memoryConfig.limit,
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  worker.checkMemoryUsage();

  totalmem.mockReturnValue(memoryConfig.totalMem);

  forkInterface.emit('message', [
    PARENT_MESSAGE_MEM_USAGE,
    memoryConfig.processHeap,
  ]);

  expect(totalmem).not.toHaveBeenCalled();
  expect(forkInterface.kill).toHaveBeenCalledTimes(1);
});

it('should restart immediately when limit is 0 without checking memory', () => {
  const worker = new Worker({
    forkOptions: {},
    idleMemoryLimit: 0,
    maxRetries: 3,
    workerPath: '/tmp/foo',
  } as WorkerOptions);

  const onProcessStart = jest.fn();
  const onProcessEnd = jest.fn();
  const onCustomMessage = jest.fn();

  worker.send(
    [CHILD_MESSAGE_CALL, false, 'test', []] as ChildMessageCall,
    onProcessStart,
    onProcessEnd,
    onCustomMessage,
  );

  expect(onProcessStart).toHaveBeenCalledTimes(1);
  expect(onProcessEnd).not.toHaveBeenCalled();
  expect(onCustomMessage).not.toHaveBeenCalled();

  forkInterface.emit('message', [PARENT_MESSAGE_OK]);
  expect(onProcessEnd).toHaveBeenCalledTimes(1);
  expect(onCustomMessage).not.toHaveBeenCalled();

  expect(totalmem).not.toHaveBeenCalled();
  expect(forkInterface.send).not.toHaveBeenCalledWith(
    [CHILD_MESSAGE_MEM_USAGE],
    expect.any(Function),
  );
  expect(worker.state).toBe(WorkerStates.RESTARTING);
  expect(forkInterface.kill).toHaveBeenCalledTimes(1);
});

describe('ending the worker during an idle memory restart', () => {
  const noop = () => {};
  let worker: InstanceType<typeof Worker>;

  beforeEach(() => {
    worker = new Worker({
      forkOptions: {},
      idleMemoryLimit: 1000,
      maxRetries: 3,
      workerPath: '/tmp/foo',
    } as WorkerOptions);

    // The last call finishes, so the worker asks the child for its memory.
    worker.send([CHILD_MESSAGE_CALL, false, 'foo', []], noop, noop, noop);
    forkInterface.emit('message', [PARENT_MESSAGE_OK]);
  });

  it('does not start a new child when the end message comes before the memory reply', async () => {
    const child = forkInterface;

    worker.send([CHILD_MESSAGE_END, false], noop, noop, noop);
    child.emit('message', [PARENT_MESSAGE_MEM_USAGE, 2000]);
    child.emit('exit', null, 'SIGTERM');

    expect(child.kill).toHaveBeenCalledWith('SIGTERM');
    expect(childProcess.fork).toHaveBeenCalledTimes(1);
    await worker.waitForExit();
  });

  it('does not start a new child when the end message comes before the old child exits', async () => {
    const child = forkInterface;

    child.emit('message', [PARENT_MESSAGE_MEM_USAGE, 2000]);
    worker.send([CHILD_MESSAGE_END, false], noop, noop, noop);
    child.emit('exit', null, 'SIGTERM');

    expect(child.kill).toHaveBeenCalledWith('SIGTERM');
    expect(childProcess.fork).toHaveBeenCalledTimes(1);
    await worker.waitForExit();
  });

  it('kills the new child without waiting for it when the end message comes after the old child exits', async () => {
    forkInterface.emit('message', [PARENT_MESSAGE_MEM_USAGE, 2000]);
    forkInterface.emit('exit', null, 'SIGTERM');
    const newChild = forkInterface;

    worker.send([CHILD_MESSAGE_END, false], noop, noop, noop);
    newChild.emit('exit', null, 'SIGTERM');

    expect(newChild.kill).toHaveBeenCalledWith('SIGTERM');
    expect(newChild.send).not.toHaveBeenCalledWith(
      [CHILD_MESSAGE_END, false],
      expect.any(Function),
    );
    await worker.waitForExit();
  });

  it('sends the next call to the new child', () => {
    const request: ChildMessageCall = [CHILD_MESSAGE_CALL, false, 'bar', []];

    forkInterface.emit('message', [PARENT_MESSAGE_MEM_USAGE, 2000]);
    forkInterface.emit('exit', null, 'SIGTERM');
    worker.send(request, noop, noop, noop);

    expect(childProcess.fork).toHaveBeenCalledTimes(2);
    expect(jest.mocked(forkInterface.send).mock.calls[1][0]).toEqual(request);
  });
});

describe('sending the next call during an idle memory check', () => {
  const noop = () => {};
  const firstCall: ChildMessageCall = [CHILD_MESSAGE_CALL, false, 'foo', []];
  const nextCall: ChildMessageCall = [CHILD_MESSAGE_CALL, false, 'bar', []];

  const createWorker = (idleMemoryLimit: number, maxRetries = 3) =>
    new Worker({
      forkOptions: {},
      idleMemoryLimit,
      maxRetries,
      workerPath: '/tmp/foo',
    } as WorkerOptions);

  const callsSentTo = (child: typeof forkInterface) =>
    jest
      .mocked(child.send)
      .mock.calls.map(([message]) => message as ChildMessage)
      .filter(([type]) => type === CHILD_MESSAGE_CALL);

  it('waits for the memory reply', () => {
    const worker = createWorker(1000);
    worker.send(firstCall, noop, noop, noop);
    forkInterface.emit('message', [PARENT_MESSAGE_OK]);

    worker.send(nextCall, noop, noop, noop);
    expect(callsSentTo(forkInterface)).toEqual([firstCall]);

    forkInterface.emit('message', [PARENT_MESSAGE_MEM_USAGE, 500]);
    expect(callsSentTo(forkInterface)).toEqual([firstCall, nextCall]);
    expect(childProcess.fork).toHaveBeenCalledTimes(1);
  });

  it.each([
    {idleMemoryLimit: 1000, name: 'above the limit'},
    {idleMemoryLimit: 0, name: 'with a limit of 0'},
  ])('sends the call only to the new child $name', ({idleMemoryLimit}) => {
    const worker = createWorker(idleMemoryLimit);
    const oldChild = forkInterface;
    worker.send(firstCall, noop, noop, noop);
    oldChild.emit('message', [PARENT_MESSAGE_OK]);

    worker.send(nextCall, noop, noop, noop);
    oldChild.emit('message', [PARENT_MESSAGE_MEM_USAGE, 2000]);
    oldChild.emit('exit', null, 'SIGTERM');

    expect(forkInterface).not.toBe(oldChild);
    expect(callsSentTo(oldChild)).toEqual([firstCall]);
    expect(callsSentTo(forkInterface)).toEqual([nextCall]);
  });

  it('does not count the restart as a retry of the call', () => {
    const worker = createWorker(1000, 0);
    const onEnd = jest.fn();
    worker.send(firstCall, noop, noop, noop);
    forkInterface.emit('message', [PARENT_MESSAGE_OK]);

    worker.send(nextCall, noop, onEnd, noop);
    forkInterface.emit('message', [PARENT_MESSAGE_MEM_USAGE, 2000]);
    forkInterface.emit('exit', null, 'SIGTERM');

    expect(onEnd).not.toHaveBeenCalled();
    expect(callsSentTo(forkInterface)).toEqual([nextCall]);
  });

  it('sends the call to the new child when the old child crashes before it replies', () => {
    const worker = createWorker(1000);
    const oldChild = forkInterface;
    worker.send(firstCall, noop, noop, noop);
    oldChild.emit('message', [PARENT_MESSAGE_OK]);

    worker.send(nextCall, noop, noop, noop);
    oldChild.emit('exit', 1, null);

    expect(callsSentTo(oldChild)).toEqual([firstCall]);
    expect(callsSentTo(forkInterface)).toEqual([nextCall]);
  });

  it('sends the call once when the previous call ran out of retries', () => {
    const worker = createWorker(1000);
    worker.send(
      firstCall,
      noop,
      error => {
        expect(error).toBeInstanceOf(Error);
        worker.send(nextCall, noop, noop, noop);
      },
      noop,
    );

    for (let crash = 0; crash < 4; crash++) {
      forkInterface.emit('exit', 1, null);
    }
    forkInterface.emit('message', [PARENT_MESSAGE_MEM_USAGE, 500]);

    expect(callsSentTo(forkInterface)).toEqual([nextCall]);
  });
});
