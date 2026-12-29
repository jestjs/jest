---
jest-haste-map: patch
---

Pick up files that change while Jest starts in watch mode. With watchman, the watcher subscribes from the clock of the initial crawl. Without it, the watcher starts before the crawl
