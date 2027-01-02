---
jest-diff: patch
---

Speed up diffs. Objects are formatted once instead of twice, so a diff of two arrays of 100 objects takes 1.5 ms instead of 2.4 ms. The time is no longer quadratic if the lines that both values have are in the same order, so a diff of two arrays of 200 objects that all changed takes 3.5 ms instead of 15.6 ms, and a diff of two arrays of 2,000 different numbers takes 1.8 ms instead of 33 ms. A diff of two texts of 20,000 characters with 1% changed takes 2.1 ms instead of 2.9 ms
