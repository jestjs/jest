---
'@jest/expect-utils': patch
_:
  pr: 16614
---

Compare `Blob` and `File` objects by their size, type and, for files, name, so that two different files are no longer equal in `toEqual`, `toStrictEqual` and `toHaveBeenCalledWith`
