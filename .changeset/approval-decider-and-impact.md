---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

An Approval Request decision can now say who or what decided it. `ApprovalDecision` and the `approval_request.decided` webhook carry an optional `decidedBy` (`end_user`, `reviewer`, `policy` or `system`) and, for a `policy` decision, an optional `policyGrantId` and `policyVersion`. Nothing is sent yet, so existing code is unaffected. `reason` keeps its two values. The new `ApprovalDecidedBy` type is exported from `@linealabs/sdk/user` and `@linealabs/sdk-react`.

Every public operation also declares an impact class (`read`, `write_reversible` or `write_irreversible`) in the generated OpenAPI file as `x-linea-impact`, and in the route reference.
