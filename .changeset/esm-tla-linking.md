---
jest-runtime: patch
---

Evaluate an ESM graph that contains top-level `await` in the order Node does, and only after the whole graph has linked. A sibling of a module with top-level `await` could run too early, and modules could run before a link error surfaced. Such a graph also compiles each module once now; a deep graph compiled the modules above the `await` once per ancestor
