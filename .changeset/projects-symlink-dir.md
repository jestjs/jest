---
'jest-config': minor
---

Accept directories that are symbolic links in `projects`. Jest left them out without a message, or failed with "No configuration found for any project" when there was no other project. A glob in `projects` now also matches such directories. If it matches a link and its target, the tests there run twice
