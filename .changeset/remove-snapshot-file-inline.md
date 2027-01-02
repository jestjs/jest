---
'jest-snapshot': patch
---

Remove the snapshot file with `--updateSnapshot` when the same run writes inline snapshots and no external snapshots are left. Before, it took a second run
