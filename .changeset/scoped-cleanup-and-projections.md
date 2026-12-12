---
'@gertsai/di': minor
'@gertsai/entity-queries': minor
---

- Add a synchronous cleanup scope for registering and draining LIFO cleanup callbacks.
- Allow entity queries to read UID projections without fetching full rows when the reader supports it.
