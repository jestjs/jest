---
expect: patch
---

Report a matcher error when `toBeInstanceOf` or `toThrow` is given a function that cannot be used with `instanceof`, such as an arrow function or a method, instead of throwing the engine's bare `TypeError`. This includes primitives, so `expect(1).not.toBeInstanceOf(() => {})` now fails
