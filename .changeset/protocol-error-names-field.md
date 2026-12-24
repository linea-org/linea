---
"@linealabs/sdk": patch
---

`LineaProtocolError` and `LineaUserProtocolError` now name the first field that failed validation when its path can be safely derived from the response schema. Dynamic keys and array indices are masked, and validation details remain on `cause`.
