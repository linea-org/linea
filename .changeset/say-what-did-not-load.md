---
"@linealabs/sdk-react": patch
---

- `ApprovalQueue` says that it is loading or could not load until a list has arrived. With the API down it used to say "Nothing needs you right now". For the same reason, `useApprovalRequests` no longer reports `connection: "reconnecting"` before its first list.
- `useExecution` keeps its `error` until a read works, so a run that does not exist (`status` 404) can be told from one that is loading. The same refusal is not reported again, so `RunStatus` calls `onError` once for it.
