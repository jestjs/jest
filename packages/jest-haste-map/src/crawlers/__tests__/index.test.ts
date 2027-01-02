/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {createEmptyMap} from '../../lib/util';
import {crawl} from '../index';
import {nodeCrawl} from '../node';
import {watchmanCrawl} from '../watchman';

jest.mock('../node');
jest.mock('../watchman');

const mockNodeCrawl = nodeCrawl as jest.MockedFunction<typeof nodeCrawl>;
const mockWatchmanCrawl = watchmanCrawl as jest.MockedFunction<
  typeof watchmanCrawl
>;

const mockConsole = {warn: jest.fn()} as unknown as Console;

const crawlerOptions = {
  computeSha1: false,
  console: mockConsole,
  data: createEmptyMap(),
  enableSymlinks: false,
  extensions: ['js'],
  forceNodeFilesystemAPI: false,
  ignore: () => false,
  retainAllFiles: false,
  rootDir: '/root',
  roots: ['/root'],
  watchmanSockname: undefined,
};

const mockResult = {
  changedFiles: new Map(),
  hasteMap: crawlerOptions.data,
  removedFiles: new Map(),
};

describe('crawl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses watchman when useWatchman is true', async () => {
    mockWatchmanCrawl.mockResolvedValue(mockResult);
    await crawl(crawlerOptions, true);
    expect(mockWatchmanCrawl).toHaveBeenCalledTimes(1);
    expect(mockNodeCrawl).not.toHaveBeenCalled();
  });

  it('uses node when useWatchman is false', async () => {
    mockNodeCrawl.mockResolvedValue(mockResult);
    await crawl(crawlerOptions, false);
    expect(mockNodeCrawl).toHaveBeenCalledTimes(1);
    expect(mockWatchmanCrawl).not.toHaveBeenCalled();
  });

  it('falls back to node when watchman fails', async () => {
    const watchmanError = new Error('watchman unavailable');
    mockWatchmanCrawl.mockRejectedValue(watchmanError);
    mockNodeCrawl.mockResolvedValue(mockResult);

    const result = await crawl(crawlerOptions, true);
    expect(result).toBe(mockResult);
    expect(mockNodeCrawl).toHaveBeenCalledTimes(1);
  });

  it('drops the cached clocks when it falls back to node', async () => {
    mockWatchmanCrawl.mockRejectedValue(new Error('watchman unavailable'));
    mockNodeCrawl.mockResolvedValue(mockResult);
    const data = createEmptyMap();
    data.clocks.set('', 'c:from-an-earlier-run');

    await crawl({...crawlerOptions, data}, true);

    expect(data.clocks.size).toBe(0);
  });

  it('calls `onWatchmanFailure` before it falls back to node', async () => {
    mockWatchmanCrawl.mockRejectedValue(new Error('watchman unavailable'));
    const calls: Array<string> = [];
    mockNodeCrawl.mockImplementationOnce(async () => {
      calls.push('nodeCrawl');
      return mockResult;
    });

    await crawl(crawlerOptions, true, async () => {
      await Promise.resolve();
      calls.push('onWatchmanFailure');
    });

    expect(calls).toEqual(['onWatchmanFailure', 'nodeCrawl']);
  });

  it('does not call `onWatchmanFailure` when watchman works', async () => {
    mockWatchmanCrawl.mockResolvedValue(mockResult);
    const onWatchmanFailure = jest.fn(async () => {});

    await crawl(crawlerOptions, true, onWatchmanFailure);

    expect(onWatchmanFailure).not.toHaveBeenCalled();
  });

  it('throws a combined error when watchman fails and node retry also fails', async () => {
    mockWatchmanCrawl.mockRejectedValue(new Error('watchman error'));
    mockNodeCrawl.mockRejectedValue(new Error('node error'));

    await expect(crawl(crawlerOptions, true)).rejects.toThrow(
      'Crawler retry failed',
    );
  });

  it('combined error message includes both original error messages', async () => {
    mockWatchmanCrawl.mockRejectedValue(new Error('watchman failed'));
    mockNodeCrawl.mockRejectedValue(new Error('node failed'));

    await expect(crawl(crawlerOptions, true)).rejects.toThrow(
      /watchman failed.*node failed/s,
    );
  });

  it('does not retry when useWatchman is false and node fails', async () => {
    const nodeError = new Error('node error');
    mockNodeCrawl.mockRejectedValue(nodeError);

    await expect(crawl(crawlerOptions, false)).rejects.toThrow(nodeError);
    expect(mockNodeCrawl).toHaveBeenCalledTimes(1);
  });
});
