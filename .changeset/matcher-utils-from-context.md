---
expect: patch
---

Make the built-in matchers format their messages with `this.utils`, so a custom matcher that calls one with its own `utils` controls how it prints. Code that calls the matchers from `expect/build/matchers` or `expect/build/toThrowMatchers` directly must now provide `this.utils`, and the `this.utils` object that matchers receive is frozen
