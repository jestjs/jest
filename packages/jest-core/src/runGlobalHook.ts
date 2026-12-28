/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {Test} from '@jest/test-result';
import {createScriptTransformer} from '@jest/transform';
import type {Config} from '@jest/types';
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

      const transformer = await createScriptTransformer(projectConfig);

      try {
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
      teardownErrors.map(error => error.message).join('\n'),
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
  if (
    isError(error) &&
    (Object.getOwnPropertyDescriptor(error, 'message')?.writable ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(error), 'message')
        ?.writable)
  ) {
    error.message = `Jest: Got error running ${moduleName} - ${modulePath}, reason: ${error.message}`;

    return error;
  }

  return new Error(
    `Jest: Got error running ${moduleName} - ${modulePath}, reason: ${prettyFormat(
      error,
      {maxDepth: 3},
    )}`,
    {cause: error},
  );
}
