---
jest-environment-node: major
---

Run tests with an ordinary global object, which makes reading a global such as `Object` or `Promise` about 100 times faster. In strict mode, assigning to an undeclared variable now throws a `ReferenceError`, as it does in Node
