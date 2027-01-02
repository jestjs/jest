---
jest-runtime: major
---

Evaluate an ESM graph that contains top-level `await` in the order Node does, and only after the whole graph has linked. A sibling of a module with top-level `await` could run too early, and modules could run before a link error surfaced. Such a graph also compiles each module once now; a deep graph compiled the modules above the `await` once per ancestor. The CommonJS dependencies of such a graph now run before all its ES modules, as they do in a graph without top-level `await`; an ES module could run before a CommonJS module that a later `import` loads
