---
jest-runner: patch
jest-runtime: major
---

Include code that tests run in Node.js child processes and worker threads in the coverage report with `coverageProvider: 'v8'`. Coverage can go up or down, because the report can also contain files that only a child process loads
