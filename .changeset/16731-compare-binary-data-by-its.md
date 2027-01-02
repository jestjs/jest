---
'@jest/expect-utils': major
---

Compare an `ArrayBuffer`, a `SharedArrayBuffer` and a `DataView` by their bytes, and leave binary data to that comparison in `subsetEquality`, so `expect(bufferA).toEqual(bufferB)` and `toMatchObject` no longer pass for different bytes. Properties added to a buffer or a view are compared as before, a detached buffer is compared without reading its bytes, and binary data that matches is not reported as a difference. A value that only carries a binary tag, and a view that no longer fits its buffer, are compared by their keys instead.
