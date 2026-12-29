---
"@linealabs/sdk": patch
"@linealabs/sdk-react": patch
---

Docs: the samples use UUIDs and provision the External Subject before starting a
run, and say to pass a stable `idempotencyKey` when something must happen once.
The samples are now type-checked against the built packages.
