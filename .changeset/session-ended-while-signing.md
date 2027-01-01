---
"@linealabs/sdk": patch
"@linealabs/sdk-react": patch
---

A request that is being signed when its session ends rejects with `LineaUserSessionError` (`session_expired`) instead of a storage or keystore error such as "Stored Linea proof key is invalid". `useApprovalRequests` keeps reporting `session_expired` when a slower read finishes after a refused refresh.
