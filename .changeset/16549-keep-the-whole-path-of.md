---
jest-message-util: patch
_:
  pr: 16549
---

Keep the whole path of a stack frame whose directory contains parentheses (such as `project (1)` or `C:\Users\Jane (Work)`) instead of printing it as `<dir>../../../file.js`, and render the code frame for an anonymous top frame in such a directory
