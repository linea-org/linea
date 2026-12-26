---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

`LineaEnvironment` has an `agents` resource. `agents.start` starts a deployed Agent and `agents.run` also waits for it to finish. Pass the shape of the Agent's input contract as a type argument, as in `agents.start<{ repository: string }>`, to have `input` type-checked. `executions.start` with an `agentId` keeps working.

Nothing is renamed in code. The docs now use one name for each of these:

| Say                | For                                                         | Not                        |
| ------------------ | ----------------------------------------------------------- | -------------------------- |
| workspace API key  | the `lin_` key from Settings, API keys                      | workspace key              |
| Agent              | what `agents.start` and `agents.run` start                  | workflow                   |
| Workflow           | what `workflows` builds and `executions.start` usually runs | Agent                      |
| `replaceDraft`     | saving a Workflow's draft                                   | `saveDraft`                |
| `executions.start` | starting a run                                              | `run`, except `agents.run` |
