import { describe, expect, it } from "vitest"
import {
  executionErrorCodes,
  executionSchema,
  isExecutionErrorCode,
} from "../src"

const id = "3f0c1c52-7f0a-4c8e-9a8b-0d3a3f1b2c4d"
const timestamp = "2026-12-27T00:00:00Z"
const run = {
  id: id,
  environmentId: id,
  externalSubjectId: id,
  conversationId: null,
  status: "failed",
  output: null,
  error: { code: "execution_failed", message: "Execution failed" },
  createdAt: timestamp,
  startedAt: timestamp,
  completedAt: timestamp,
}
const roots = [
  ["Workflow", { workflowId: id }],
  ["Agent", { workflowId: null, agentId: id }],
] as const

const error = {
  code: "approval_rejected",
  message: "An action was rejected",
  failedStep: { id: "agent:tool:0:1", type: "connector" },
}
const approval = {
  id: id,
  status: "decided",
  outcome: "rejected",
  reason: "human",
  requestedAt: timestamp,
  decidedAt: timestamp,
}

describe.each(roots)("outcome fields of %s runs", (_, root) => {
  it("parses a run that carries neither a failed step nor an approval", () => {
    expect(executionSchema.parse({ ...run, ...root })).toEqual({
      ...run,
      ...root,
    })
  })

  it("parses the failed step and the approval outcome", () => {
    const failed = { ...run, ...root, error, approval }
    expect(executionSchema.parse(failed)).toEqual(failed)
  })

  it("parses a pending approval and no approval", () => {
    const paused = { ...run, ...root, status: "paused", error: null }
    const pending = {
      ...approval,
      status: "pending",
      outcome: null,
      reason: null,
      decidedAt: null,
    }
    expect(
      executionSchema.safeParse({ ...paused, approval: pending }).success
    ).toBe(true)
    expect(
      executionSchema.safeParse({ ...paused, approval: null }).success
    ).toBe(true)
  })

  it("parses a code added after this version", () => {
    const later = { ...run, ...root, error: { ...error, code: "later_code" } }
    expect(executionSchema.parse(later).error?.code).toBe("later_code")
  })

  it.each(["status", "outcome", "reason"])(
    "parses an approval %s added after this version",
    (field) => {
      const later = {
        ...run,
        ...root,
        approval: { ...approval, [field]: "later_value" },
      }
      expect(executionSchema.parse(later)).toEqual(later)
    }
  )

  it("refuses fields the protocol does not list", () => {
    expect(
      executionSchema.safeParse({
        ...run,
        ...root,
        error: { ...error, providerResponse: "secret" },
      }).success
    ).toBe(false)
    expect(
      executionSchema.safeParse({
        ...run,
        ...root,
        approval: { ...approval, comment: "secret" },
      }).success
    ).toBe(false)
  })
})

describe("execution error codes", () => {
  it("tells a known code from a later one", () => {
    expect(executionErrorCodes.every(isExecutionErrorCode)).toBe(true)
    expect(isExecutionErrorCode("later_code")).toBe(false)
    expect(isExecutionErrorCode("toString")).toBe(false)
  })
})
