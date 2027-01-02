---
jest-message-util: patch
---

Format errors faster. The code frame no longer highlights the lines below it, so an error on line 300 of a test file of 2,500 lines takes 0.7 ms to format instead of 5.3 ms. The `testMatch` globs are compiled once instead of for each line of a stack, and most lines skip the check for Node.js internals, so an error without a code frame takes 0.02 ms instead of 0.07 ms
