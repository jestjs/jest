---
jest-circus: patch
---

Report `beforeAll` failures only for tests that would run. `--collect-tests` now matches execution for `describe.only` inside `describe.skip`. Blocks with only `test.todo` tests now skip both `beforeAll` and `afterAll`, just like blocks with only skipped tests. If a file opens a resource at the top level and closes it in `afterAll`, move the setup into `beforeAll` so the two hooks run together
