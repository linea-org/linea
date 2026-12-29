---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
---

Five new `PublicErrorCode` values: `conflict` (409), `unprocessable` (422), `payload_too_large` (413), `internal_error` (500) and `recent_authentication_required` (403). An exhaustive `switch` over the codes needs the new cases. SDK versions before this one do not know them.
