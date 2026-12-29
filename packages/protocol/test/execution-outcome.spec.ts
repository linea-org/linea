import { describe, expect, it } from "vitest"
import {
  executionErrorCodes,
  executionSchema,
  isExecutionErrorCode,
  eventEnvelopeSchema,
  webhookEnvelopeSchema,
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

  it.each([
    [{ expiresAt: timestamp, reviewUrl: "https://app.example/review/1" }],
    [{ expiresAt: null }],
    [{ reviewUrl: "http://localhost:3000/review/1" }],
  ])("parses a pending approval with %o", (link) => {
    const paused = {
      ...run,
      ...root,
      status: "paused",
      error: null,
      approval: {
        ...approval,
        status: "pending",
        outcome: null,
        reason: null,
        decidedAt: null,
        ...link,
      },
    }
    expect(executionSchema.parse(paused)).toEqual(paused)
  })

  it("refuses a review link that is not a URL", () => {
    expect(
      executionSchema.safeParse({
        ...run,
        ...root,
        approval: { ...approval, reviewUrl: "/review/1" },
      }).success
    ).toBe(false)
  })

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

describe("the review link on approval webhooks", () => {
  const event = (type: string, extra: object) => ({
    id: `evt_${id}`,
    version: 1,
    createdAt: timestamp,
    environmentId: id,
    type,
    data: {
      approvalRequestId: id,
      executionId: id,
      status: "pending",
      ...extra,
    },
  })
  const reviewUrl = "https://app.example/review/1"

  it.each([[{}], [{ reviewUrl }]])("parses a new request with %o", (extra) => {
    const created = event("approval_request.created", extra)
    expect(webhookEnvelopeSchema.parse(created)).toEqual(created)
  })

  it("lists no link on a request that is no longer new", () => {
    const cancelled = event("approval_request.cancelled", { reviewUrl })
    expect(webhookEnvelopeSchema.safeParse(cancelled).success).toBe(false)
  })
})

describe("the cancelled run event", () => {
  const event = (type: string, status: string) => ({
    id: `evt_${id}`,
    version: 1,
    createdAt: timestamp,
    environmentId: id,
    type,
    data: { executionId: id, status },
  })

  it("parses on the stream and as a webhook", () => {
    const cancelled = event("execution.cancelled", "cancelled")
    expect(webhookEnvelopeSchema.parse(cancelled)).toEqual(cancelled)
    expect(eventEnvelopeSchema.parse(cancelled)).toEqual(cancelled)
  })

  it.each([
    ["execution.cancelled", "failed"],
    ["execution.failed", "cancelled"],
  ])("refuses %s with status %s", (type, status) => {
    expect(webhookEnvelopeSchema.safeParse(event(type, status)).success).toBe(
      false
    )
  })
})

describe("execution error codes", () => {
  it("tells a known code from a later one", () => {
    expect(executionErrorCodes.every(isExecutionErrorCode)).toBe(true)
    expect(isExecutionErrorCode("later_code")).toBe(false)
    expect(isExecutionErrorCode("toString")).toBe(false)
  })
})
