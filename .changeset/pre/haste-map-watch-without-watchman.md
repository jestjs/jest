---
jest-haste-map: patch
---

Start watch mode when Watchman is installed and its crawl fails, for example because the server does not answer or refuses the root. The crawl already fell back to the Node crawler with a warning, and watch mode then failed with `Failed to start watch mode.` It now falls back to the other watcher too.
