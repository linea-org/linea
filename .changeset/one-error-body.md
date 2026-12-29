---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
---

Every `/v1` error of the API now has the public body, so the workaround for the server framework's own body is gone. The OpenAPI document no longer offers it as an alternative on builder routes, and `LineaApiError` no longer derives `code` from the HTTP status or reads a top-level `message`. An answer that is not the API's, as from a proxy, now has `code` `undefined` and the status text as `message`; decide on `status` there.
