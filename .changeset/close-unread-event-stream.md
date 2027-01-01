---
"@linealabs/sdk": patch
---

`events.stream()` closes its connection when you stop reading at the `connected` update. It stayed open before and could use up one of the session's event streams.
