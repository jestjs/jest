/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// `-ib` is short for `-i -b`. Only the last letter of a group can have a value,
// which is after a `=`, or a number right after the letter.
const BAIL_OPTION = /^(?:--bail(?==|$)|-([efiou]*)b)(?:=(.*)|(\d.*))?$/;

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

    const match = BAIL_OPTION.exec(arg);
    const ownValue = match?.[2] ?? match?.[3];
    const value = match ? (ownValue ?? rawArgv[i + 1]) : undefined;
    if (value !== undefined && /^\d+$/.test(value)) {
      bail = Number(value);
      if (match?.[1]) {
        args.push(`-${match[1]}`);
      }
      // Last and with a value, so that `yargs` doesn't use the next argument as
      // one.
      args.push('--bail=true');
      if (ownValue === undefined) {
        i++;
      }
    } else {
      if (
        ownValue !== undefined &&
        !/^(['"]?)(?:true|false)\1$/.test(ownValue)
      ) {
        throw new Error(
          `The --bail option must be a number, true or false, but received "${ownValue}".`,
        );
      }
      // `-bi` is a group too, but `b` can only take a value at the end of one.
      if (match || /^-[efiou]*b/.test(arg)) {
        // The last one counts, and this one has no number.
        bail = undefined;
      }
      args.push(arg);
    }
  }

  return {args, bail};
}
