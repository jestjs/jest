---
jest-cli: major
jest-config: major
---

Exit the `jest` command if the process is still running 10 seconds after the warning about open handles, instead of waiting forever. An `openHandlesTimeout` that Node can't use for a timer is now an error
