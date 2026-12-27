---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

`linea.workflows.replaceDraft` takes an optional `expectedDraftUpdatedAt`: the `draftUpdatedAt` your graph is based on, or `null` if the Workflow had no draft. A draft saved since is left alone and the call throws a `LineaApiError` with `status` 409. Without the option, the draft is replaced as before.
