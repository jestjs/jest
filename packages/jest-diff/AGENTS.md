# `jest-diff` — agent notes

## What lives here

- `index.ts` — `diff(a, b, options)` picks a comparison by type. Objects are formatted with `pretty-format` and compared line by line.
- `diffLines.ts` — line diffs. `diffLinesUnified2` compares one pair of line arrays and prints another, which is how `diff` ignores indentation. If the lengths of a pair differ, it compares the display lines instead. A caller can reject common lines with the `isCommonLine` option.
- `printDiffs.ts` — character diffs of two strings, with changed substrings highlighted. Without a common substring it falls back to a line diff.
- `getAlignedDiffs.ts` — turns character diffs into lines. It assumes that the caller appended a newline to both strings.
- `cleanupSemantic.ts` — adapted from Google's `diff-match-patch`. The header lists the changes made here.

The search for common subsequences is in `@jest/diff-sequences`.

## Hard rules

- `diff` returns `null` when it has no useful difference to show, for example for user-defined asymmetric matchers. Callers must handle that.
- When formatting with `toJSON` throws or shows no difference, `compareObjects` formats again without it. Keep both attempts.

## Benchmark

Run it when you change how values are formatted, compared or printed, or when you change `@jest/diff-sequences`. It loads `build/`, so run `yarn build:js` first:

```bash
node --allow-natives-syntax packages/jest-diff/__benchmarks__/test.mts
```

It covers `diff` on objects and numbers, and `diffStringsUnified` on text. The input is generated from fixed seeds, so results from different builds are comparable.
