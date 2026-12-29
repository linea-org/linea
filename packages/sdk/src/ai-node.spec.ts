import { describe, expectTypeOf, it } from "vitest"
import type { AiWorkflowNode, WorkflowNode } from "./index.js"

describe("AiWorkflowNode", () => {
  it("is a WorkflowNode, so a graph takes it as it is", () => {
    expectTypeOf<AiWorkflowNode>().toExtend<WorkflowNode>()
  })

  it("requires the model and the prompt, and refuses an unknown field", () => {
    const node: AiWorkflowNode = {
      id: "triage",
      type: "ai",
      config: { model: "claude-sonnet-5", prompt: "Triage the ticket" },
    }
    const missing: AiWorkflowNode = {
      id: "triage",
      type: "ai",
      // @ts-expect-error prompt is required
      config: { model: "claude-sonnet-5" },
    }
    const misspelled: AiWorkflowNode = {
      id: "triage",
      type: "ai",
      // @ts-expect-error there is no maxToken
      config: { model: "claude-sonnet-5", prompt: "Triage", maxToken: 100 },
    }

    expectTypeOf([node, missing, misspelled]).toEqualTypeOf<AiWorkflowNode[]>()
  })
})
