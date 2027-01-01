---
jest-config: patch
---

Do not change the config object, the preset or `argv` when normalizing a config. Previously, Jest wrote resolved paths into `transform` and `reporters`, so configs that share these objects changed each other, and a frozen `transform` with `babel-jest` threw a `TypeError`.
