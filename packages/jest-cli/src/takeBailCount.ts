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

    // `-ib 2` is short for `-i -b 2`.
    const isBail = arg === '--bail' || /^-[efiou]*b$/.test(arg);
    const value = isBail
      ? rawArgv[i + 1]
      : /^(?:--bail=|-b=|-b(?=\d))(.*)$/.exec(arg)?.[1];
    if (value !== undefined && /^\d+$/.test(value)) {
      bail = Number(value);
      // With a value, so that `yargs` doesn't use the next argument as one.
      args.push('--bail=true');
      if (isBail) {
        i++;
        if (arg !== '--bail' && arg.length > 2) {
          args.push(arg.slice(0, -1));
        }
      }
    } else {
      if (!isBail && value && !/^(['"]?)(?:true|false)\1$/.test(value)) {
        throw new Error(
          `The --bail option must be a number, true or false, but received "${value}".`,
        );
      }
      // `-bi` is a group too, but `b` can only take a value at the end of one.
      if (isBail || value !== undefined || /^-[efiou]*b/.test(arg)) {
        // The last one counts, and this one has no number.
        bail = undefined;
      }
      args.push(arg);
    }
  }

  return {args, bail};
}
