/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// `--bail` works without a value, so it is a boolean for `yargs`, which reads
// `--bail=2` as `false` and the `2` in `--bail 2` as a test path pattern.
export default function takeBailCount(rawArgv: Array<string>): {
  args: Array<string>;
  bail?: number;
} {
  const args: Array<string> = [];
  let bail: number | undefined;

  for (let i = 0; i < rawArgv.length; i++) {
    const arg = rawArgv[i];
    if (arg === '--') {
      args.push(...rawArgv.slice(i));
      break;
    }

    const isBail = arg === '--bail' || arg === '-b';
    const value = isBail
      ? rawArgv[i + 1]
      : /^(?:--bail=|-b=?)(.*)$/.exec(arg)?.[1];
    if (value !== undefined && /^\d+$/.test(value)) {
      bail = Number(value);
      args.push('--bail');
      if (isBail) {
        i++;
      }
    } else {
      args.push(arg);
    }
  }

  return {args, bail};
}
