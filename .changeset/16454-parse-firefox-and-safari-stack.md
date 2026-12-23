---
jest-message-util: patch
_:
  pr: 16454
---

Parse Firefox and Safari stack frames, which are written as `functionName@location` and were reported with the function name glued to the front of the file, so a browser stack rendered no code frame and pointed at a path that does not exist
