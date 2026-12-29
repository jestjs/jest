---
'jest-config': patch
---

fix: fall back to the configured TypeScript loader when native loading of a TypeScript config fails with module not found, and enable the ts-node experimental resolver so `.js` specifiers that point at `.ts` files resolve in projects using `moduleResolution: node16`
