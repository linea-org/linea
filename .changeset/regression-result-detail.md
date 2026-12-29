---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

Regression results say more about what happened. A case with no assertions has the status `no_assertions`. A run counts `errored` and `noAssertions` apart from `failed`. Each result lists what every assertion decided, with the judge model and a hash of the rubric for `llm_judge`.

The new status is a new value in a response enum: a client built before it refuses a result that carries it.
