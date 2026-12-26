---
'@jest/core': minor
'@jest/reporters': minor
'@jest/types': minor
jest-cli: minor
jest-config: minor
---

Add `--saveShard` and `--mergeShards`. Shards can save their test results and coverage, and a later run without tests merges them, calls the reporters, and checks `coverageThreshold` once for all shards. Use `--shardDirectory` to choose where the files are saved
