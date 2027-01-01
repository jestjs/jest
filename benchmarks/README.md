# Comparing benchmarks

`yarn compare-benchmark` compares a benchmark between a base revision and your checkout, uncommitted changes included, and prints a Markdown table:

```bash
$ yarn compare-benchmark --base upstream/main jest-circus 10000 flat
$ yarn compare-benchmark --base upstream/main --rounds 10 expect/sandbox toBe
```

Everything after the package goes to its benchmark. `expect/sandbox` runs `sandbox.mts` in place of `test.mts`.

The command installs and builds your checkout, and the base revision in a temporary worktree. Each round then runs your version of the benchmark once on each side. The worktree is removed at the end, also after an error or Ctrl+C.

- The default is 6 rounds. The side that goes first alternates, so with an odd number the base goes first once more than your checkout.
- Do not edit files or run anything else in the meantime.
- If `upstream/main` has commits that your branch lacks, the table includes their effect too. Pass `--base $(git merge-base upstream/main HEAD)` to leave them out.
- The benchmarks that use `bench-node` need a base revision that has it, so one from 27 December 2026 or later.

## Reading the table

A difference is significant if its p-value is below 0.05 divided by the number of rows that have one, because each of them is another chance of a false difference. The header shows the resulting level.

`no` means that the rounds do not show a difference. There can still be one. Use more rounds to find a small difference, or to check a surprising one.
