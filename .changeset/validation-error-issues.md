---
"@linealabs/protocol": patch
"@linealabs/sdk": patch
---

A `validation_failed` error can now say which fields failed: `LineaApiError` and `LineaUserApiError` expose `issues`, a list of `{ path, message }`. It is `undefined` when the API does not send it, and `message` is unchanged.
