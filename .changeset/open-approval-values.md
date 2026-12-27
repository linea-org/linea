---
"@linealabs/protocol": patch
"@linealabs/sdk": patch
"@linealabs/sdk-react": patch
---

`Execution.approval.status`, `outcome` and `reason` are strings, as `error.code` is, so a value added in a later release no longer makes reading the whole run fail in an installed SDK.
