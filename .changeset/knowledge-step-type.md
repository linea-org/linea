---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
---

`WorkflowNodeType` has `knowledge`, a step that searches a knowledge base, so `workflows.create` and `workflows.createVersion` take a graph with one. Code that lists every `WorkflowNodeType`, such as a `switch` that ends in `never` or a `Record` over it, stops compiling until it handles `knowledge`. A default case keeps it working when more types follow.
