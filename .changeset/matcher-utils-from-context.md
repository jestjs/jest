---
expect: patch
---

Make the built-in matchers format their messages with `this.utils`, so a custom matcher that calls one with its own `utils` controls how it prints. The `this.utils` object that matchers receive is now frozen
