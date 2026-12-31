/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Test} from '@jest/test-result';
import {createScriptTransformer} from '@jest/transform';
import type {Config} from '@jest/types';
import {separateMessageFromStack} from 'jest-message-util';
import {isError} from 'jest-util';
import prettyFormat from 'pretty-format';

export default async function runGlobalHook({
  allTests,
  globalConfig,
  moduleName,
}: {
  allTests: Array<Test>;
  globalConfig: Config.GlobalConfig;
  moduleName: 'globalSetup' | 'globalTeardown';
}): Promise<void> {
  const globalModulePaths = new Set(
    allTests.map(test => test.context.config[moduleName]),
  );

  if (globalConfig[moduleName]) {
    globalModulePaths.add(globalConfig[moduleName]);
  }

  const teardownErrors: Array<Error> = [];

  if (globalModulePaths.size > 0) {
    for (const modulePath of globalModulePaths) {
      if (!modulePath) {
        continue;
      }

      const correctConfig = allTests.find(
        t => t.context.config[moduleName] === modulePath,
      );

      const projectConfig = correctConfig
        ? correctConfig.context.config
        : // Fallback to first config
          allTests[0].context.config;

      try {
        const transformer = await createScriptTransformer(projectConfig);
        await transformer.requireAndTranspileModule(
          modulePath,
          async globalModule => {
            if (typeof globalModule !== 'function') {
              throw new TypeError(
                `${moduleName} file must export a function at ${modulePath}`,
              );
            }

            await globalModule(globalConfig, projectConfig);
          },
        );
      } catch (error) {
        const hookError = describeError(error, moduleName, modulePath);

        // A failed teardown must not keep the others from cleaning up.
        if (moduleName === 'globalSetup') {
          throw hookError;
        }
        teardownErrors.push(hookError);
      }
    }
  }

  if (teardownErrors.length > 1) {
    throw new AggregateError(
      teardownErrors,
      `Jest: Got ${teardownErrors.length} errors running globalTeardown`,
    );
  }
  if (teardownErrors.length === 1) {
    throw teardownErrors[0];
  }
}

function describeError(
  error: unknown,
  moduleName: string,
  modulePath: string,
): Error {
  const getMessage = (reason: string) =>
    `Jest: Got error running ${moduleName} - ${modulePath}, reason: ${reason}`;

  // Reading or printing what was thrown can throw too.
  try {
    if (!isError(error)) {
      return new Error(getMessage(prettyFormat(error, {maxDepth: 3})), {
        cause: error,
      });
    }

    const message = getMessage(error.message);
    if (Reflect.set(error, 'message', message)) {
      return error;
    }

    // The message of some errors is read-only.
    const copy = new Error(message, {cause: error});
    const {stack} = separateMessageFromStack(error.stack ?? '');
    copy.stack = `${error.name}: ${message}\n${stack}`;
    return copy;
  } catch {
    return new Error(getMessage('a value that cannot be printed'), {
      cause: error,
    });
  }
}
