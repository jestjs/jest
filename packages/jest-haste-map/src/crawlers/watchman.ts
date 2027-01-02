/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as path from 'node:path';
import * as watchman from 'fb-watchman';
import H from '../constants';
import * as fastPath from '../lib/fast_path';
import {findNestedWatchRoot} from '../lib/findNestedWatchRoot';
import normalizePathSep from '../lib/normalizePathSep';
import {connectClientToSockname} from '../lib/watchmanSockname';
import type {
  CrawlerOptions,
  FileData,
  FileMetaData,
  InternalHasteMap,
} from '../types';

type WatchmanRoots = Map<string, Array<string>>;

type WatchmanListCapabilitiesResponse = {
  capabilities: Array<string>;
};

type WatchmanCapabilityCheckResponse = {
  // { 'suffix-set': true }
  capabilities: Record<string, boolean>;
  // '2021.06.07.00'
  version: string;
};

type WatchmanWatchResponse = {
  watch: string;
};

type WatchmanWatchProjectResponse = WatchmanWatchResponse & {
  relative_path?: string;
};

type WatchmanQueryResponse = {
  warning?: string;
  is_fresh_instance: boolean;
  version: string;
  clock:
    | string
    | {
        scm: {'mergebase-with': string; mergebase: string};
        clock: string;
      };
  files: Array<{
    name: string;
    exists: boolean;
    mtime_ms: number | {toNumber: () => number};
    size: number;
    'content.sha1hex'?: string;
  }>;
};

const watchmanURL = 'https://facebook.github.io/watchman/docs/troubleshooting';

function watchmanError(error: Error): Error {
  error.message =
    `Watchman error: ${error.message.trim()}. Make sure watchman ` +
    `is running for this project. See ${watchmanURL}.`;
  return error;
}

/**
 * Wrap watchman capabilityCheck method as a promise.
 *
 * @param client watchman client
 * @param caps capabilities to verify
 * @returns a promise resolving to a list of verified capabilities
 */
async function capabilityCheck(
  client: watchman.Client,
  caps: Partial<watchman.Capabilities>,
): Promise<WatchmanCapabilityCheckResponse> {
  return new Promise((resolve, reject) => {
    client.capabilityCheck(
      // @ts-expect-error: incorrectly typed
      caps,
      (error, response) => {
        if (error) {
          reject(error);
        } else {
          resolve(response);
        }
      },
    );
  });
}

// Watch roots can nest, so a file belongs to the deepest root that contains it.
function findWatchRoot(
  watchRoots: Array<string>,
  filePath: string,
): string | undefined {
  let deepest: string | undefined;
  for (const watchRoot of watchRoots) {
    const isInside = filePath.startsWith(
      normalizePathSep(watchRoot) + path.sep,
    );
    if (
      isInside &&
      (deepest === undefined || watchRoot.length > deepest.length)
    ) {
      deepest = watchRoot;
    }
  }
  return deepest;
}

export async function watchmanCrawl(options: CrawlerOptions): Promise<{
  changedFiles?: FileData;
  removedFiles: FileData;
  hasteMap: InternalHasteMap;
}> {
  const fields = ['name', 'exists', 'mtime_ms', 'size'];
  const {console, data, extensions, ignore, rootDir, roots} = options;
  const defaultWatchExpression: Array<any> = ['allof', ['type', 'f']];
  const clocks = data.clocks;
  const client = new watchman.Client();

  // fb-watchman reports connection and daemon-startup failures as a client
  // `error` event rather than through a command callback. Without a listener
  // already attached, the first such failure is an unhandled `error` that
  // takes the process down instead of letting the caller retry with the node
  // crawler, so subscribe before issuing any command.
  // The callbacks of commands that are still queued when the client fails are
  // never called either, so every request also rejects on the client error.
  // Otherwise the crawl never settles, and Jest can exit with code 0 without
  // running any tests.
  let clientError: Error | undefined;
  const {promise: clientFailed, reject: rejectOnClientError} =
    Promise.withResolvers<never>();
  // A failure with no request waiting is rethrown after the crawl instead, so
  // don't let it become an unhandled rejection.
  clientFailed.catch(() => undefined);
  client.on('error', error => {
    clientError = watchmanError(error);
    rejectOnClientError(clientError);
  });
  const unlessClientFails = <T>(request: Promise<T>): Promise<T> =>
    Promise.race([request, clientFailed]);

  if (options.watchmanSockname !== undefined) {
    connectClientToSockname(client, options.watchmanSockname);
  }

  const cmd = <T>(...args: Array<any>): Promise<T> =>
    unlessClientFails(
      new Promise((resolve, reject) =>
        // @ts-expect-error: client is typed strictly, but incomplete
        client.command(args, (error, result) =>
          error ? reject(watchmanError(error)) : resolve(result),
        ),
      ),
    );

  async function watchProject(
    root: string,
  ): Promise<WatchmanWatchProjectResponse> {
    const response = await cmd<WatchmanWatchProjectResponse>(
      'watch-project',
      root,
    );
    const nested = findNestedWatchRoot(response.watch, response.relative_path);
    if (!nested) {
      return response;
    }

    const {watch} = await cmd<WatchmanWatchResponse>('watch', nested.root);
    return {relative_path: nested.relativePath, watch};
  }

  async function getWatchmanRoots(
    roots: Array<string>,
  ): Promise<WatchmanRoots> {
    const watchmanRoots = new Map();
    await Promise.all(
      roots.map(async root => {
        const response = await watchProject(root);
        const existing = watchmanRoots.get(response.watch);
        // A root can only be filtered if it was never seen with a
        // relative_path before.
        const canBeFiltered = !existing || existing.length > 0;

        if (canBeFiltered) {
          if (response.relative_path) {
            watchmanRoots.set(response.watch, [
              ...(existing || []),
              response.relative_path,
            ]);
          } else {
            // Make the filter directories an empty array to signal that this
            // root was already seen and needs to be watched for all files or
            // directories.
            watchmanRoots.set(response.watch, []);
          }
        }
      }),
    );
    return watchmanRoots;
  }

  async function queryWatchmanForDirs(rootProjectDirMappings: WatchmanRoots) {
    const results = new Map<string, WatchmanQueryResponse>();
    const freshRoots = new Set<string>();
    await Promise.all(
      [...rootProjectDirMappings].map(async ([root, directoryFilters]) => {
        const expression = [...defaultWatchExpression];
        const glob = [];

        if (directoryFilters.length > 0) {
          expression.push([
            'anyof',
            ...directoryFilters.map(dir => ['dirname', dir]),
          ]);

          for (const directory of directoryFilters) {
            for (const extension of extensions) {
              glob.push(`${directory}/**/*.${extension}`);
            }
          }
        } else {
          for (const extension of extensions) {
            glob.push(`**/*.${extension}`);
          }
        }

        // Jest is only going to store one type of clock; a string that
        // represents a local clock. However, the Watchman crawler supports
        // a second type of clock that can be written by automation outside of
        // Jest, called an "scm query", which fetches changed files based on
        // source control mergebases. The reason this is necessary is because
        // local clocks are not portable across systems, but scm queries are.
        // By using scm queries, we can create the haste map on a different
        // system and import it, transforming the clock into a local clock.
        const since = clocks.get(fastPath.relative(rootDir, root));

        const query =
          since === undefined
            ? // Without a clock, enumerate everything matching the globs
              {expression, fields, glob, glob_includedotfiles: true}
            : // With a clock available, ask only for the delta since then
              {expression, fields, since};

        const response = await cmd<WatchmanQueryResponse>('query', root, query);

        if ('warning' in response) {
          console.warn('watchman warning:', response.warning);
        }

        // When a source-control query is used, we ignore the "is fresh"
        // response from Watchman because it will be true despite the query
        // being incremental.
        const isSourceControlQuery =
          typeof since !== 'string' &&
          since?.scm?.['mergebase-with'] !== undefined;
        if (!isSourceControlQuery && response.is_fresh_instance) {
          freshRoots.add(root);
        }

        results.set(root, response);
      }),
    );

    return {
      freshRoots,
      results,
    };
  }

  const changedFiles = new Map();
  let results: Map<string, WatchmanQueryResponse>;
  let freshRoots: Set<string>;
  try {
    // https://facebook.github.io/watchman/docs/capabilities.html
    // Check adds about ~28ms
    const capabilities = await unlessClientFails(
      capabilityCheck(client, {
        // If a required capability is missing then an error will be thrown,
        // we don't need this assertion, so using optional instead.
        optional: ['suffix-set'],
      }),
    );

    if (capabilities?.capabilities['suffix-set']) {
      // If available, use the optimized `suffix-set` operation:
      // https://facebook.github.io/watchman/docs/expr/suffix.html#suffix-set
      defaultWatchExpression.push(['suffix', extensions]);
    } else {
      // Otherwise use the older and less optimal suffix tuple array
      defaultWatchExpression.push([
        'anyof',
        ...extensions.map(extension => ['suffix', extension]),
      ]);
    }

    if (options.computeSha1) {
      const {capabilities: listedCapabilities} =
        await cmd<WatchmanListCapabilitiesResponse>('list-capabilities');

      if (listedCapabilities.includes('field-content.sha1hex')) {
        fields.push('content.sha1hex');
      }
    }

    const watchmanRoots = await getWatchmanRoots(roots);
    const watchmanFileResults = await queryWatchmanForDirs(watchmanRoots);

    freshRoots = watchmanFileResults.freshRoots;
    results = watchmanFileResults.results;
  } finally {
    client.end();
  }

  if (clientError) {
    throw clientError;
  }

  // A fresh root lists all of its files, so its tracked files are dropped and
  // added back from that list. Other roots send deltas and keep their files.
  const files = freshRoots.size > 0 ? new Map(data.files) : data.files;
  const removedFiles = new Map<string, FileMetaData>();
  if (freshRoots.size > 0) {
    const watchRoots = results.keys().toArray();
    for (const [relativeFilePath, fileData] of data.files) {
      const filePath = fastPath.resolve(rootDir, relativeFilePath);
      const watchRoot = findWatchRoot(watchRoots, filePath);
      if (watchRoot === undefined || !freshRoots.has(watchRoot)) {
        continue;
      }

      files.delete(relativeFilePath);
      removedFiles.set(relativeFilePath, fileData);
    }
  }

  for (const [watchRoot, response] of results) {
    const isFresh = freshRoots.has(watchRoot);
    const fsRoot = normalizePathSep(watchRoot);
    const relativeFsRoot = fastPath.relative(rootDir, fsRoot);
    clocks.set(
      relativeFsRoot,
      // Ensure we persist only the local clock.
      typeof response.clock === 'string'
        ? response.clock
        : response.clock.clock,
    );

    for (const fileData of response.files) {
      const filePath = fsRoot + path.sep + normalizePathSep(fileData.name);
      const relativeFilePath = fastPath.relative(rootDir, filePath);
      const existingFileData = data.files.get(relativeFilePath);

      // If watchman is fresh, the removed files map starts with all files
      // and we remove them as we verify they still exist.
      if (isFresh && existingFileData && fileData.exists) {
        removedFiles.delete(relativeFilePath);
      }

      if (!fileData.exists) {
        // No need to act on files that do not exist and were not tracked.
        if (existingFileData) {
          files.delete(relativeFilePath);

          // If watchman is not fresh, we will know what specific files were
          // deleted since we last ran and can track only those files.
          if (!isFresh) {
            removedFiles.set(relativeFilePath, existingFileData);
          }
        }
      } else if (!ignore(filePath)) {
        const mtime =
          typeof fileData.mtime_ms === 'number'
            ? fileData.mtime_ms
            : fileData.mtime_ms.toNumber();
        const size = fileData.size;

        let sha1hex = fileData['content.sha1hex'];
        if (typeof sha1hex !== 'string' || sha1hex.length !== 40) {
          sha1hex = undefined;
        }

        let nextData: FileMetaData;

        if (
          existingFileData &&
          existingFileData[H.MTIME] === mtime &&
          existingFileData[H.SIZE] === size
        ) {
          nextData = existingFileData;
        } else if (
          existingFileData &&
          sha1hex &&
          existingFileData[H.SHA1] === sha1hex
        ) {
          nextData = [
            existingFileData[0],
            mtime,
            existingFileData[2],
            existingFileData[3],
            existingFileData[4],
            existingFileData[5],
          ];
        } else {
          // See ../constants.ts
          nextData = ['', mtime, size, 0, '', sha1hex ?? null];
        }

        files.set(relativeFilePath, nextData);
        changedFiles.set(relativeFilePath, nextData);
      }
    }
  }

  data.files = files;
  return {
    changedFiles: freshRoots.size > 0 ? undefined : changedFiles,
    hasteMap: data,
    removedFiles,
  };
}
