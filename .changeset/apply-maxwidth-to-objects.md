---
pretty-format: patch
jest-matcher-utils: patch
---

Apply the `maxWidth` option to object properties, as it already applies to arrays, maps and sets. An object with more properties than `maxWidth` now prints an ellipsis after the last printed property instead of printing every property. This changes Jest failure messages for wide objects, and snapshots for anyone who sets `snapshotFormat.maxWidth`. Failure messages now only truncate arrays and objects when the message would otherwise be too long, so short values with more than 10 items or properties print in full
