---
jest-message-util: patch
jest-snapshot: patch
'@jest/snapshot-utils': patch
jest-util: patch
---

Replace `graceful-fs` with `fs`, so that importing `expect` no longer patches `process.cwd` and `fs.close`
