---
jest-snapshot: patch
---

Load the right `snapshotResolver` when two configs in one process have the same `id` but different resolvers. Before, the second run could report valid snapshot files as obsolete, and delete them with `--updateSnapshot`
