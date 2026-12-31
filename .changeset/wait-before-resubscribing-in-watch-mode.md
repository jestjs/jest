---
jest-haste-map: patch
---

Keep detecting changes in watch mode without Watchman after macOS drops file events. A watcher could subscribe again while the last old subscription was being closed, and the new subscription then stayed silent.
