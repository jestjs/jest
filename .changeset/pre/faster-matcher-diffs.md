---
jest-matcher-utils: patch
---

Copy plain objects faster before a diff, and track the visited objects in a `Set`. The time is no longer quadratic, so the message of a failed `toEqual` for two arrays of 200 nested objects takes 3.7 ms instead of 5.5 ms, and for 16,000 objects 60 ms instead of 144 ms
