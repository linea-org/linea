import { z } from "zod"
import { describe, expect, expectTypeOf, it } from "vitest"
import openapi from "../../../docs/openapi.json"
import {
  createWorkflowVersionOperation,
  replaceWorkflowDraftOperation,
} from "../src/operations/workflows"
import { operationRegistry } from "../src/registry"
import {
  workflowGraphSchema,
  workflowVersionSchema,
  type WorkflowGraph,
} from "../src/resources"

type Documented = {
  operationId: string
  responses: Record<string, { content?: unknown }>
}

const documented: Documented[] = Object.values<Record<string, unknown>>(
  openapi.paths
).flatMap((path) => Object.values(path) as Documented[])
const builderIds: string[] = operationRegistry
  .filter((operation) => "surface" in operation)
  .map(({ operationId }) => operationId)

function response(operationId: string, status: string): string {
  const operation = documented.find(
    (candidate) => candidate.operationId === operationId
  )
  return JSON.stringify(operation?.responses[status]?.content)
}

describe("builder contract", () => {
  it("covers the routes behind the workflow, execution and signal clients", () => {
    expect(builderIds).toEqual([
      "listWorkflows",
      "createWorkflow",
      "getWorkflow",
      "updateWorkflow",
      "replaceWorkflowDraft",
      "createWorkflowVersion",
      "listWorkflowVersions",
      "getWorkflowVersion",
      "startWorkflowExecution",
      "listWorkflowExecutions",
      "listWorkspaceExecutions",
      "countWorkspaceExecutions",
      "getWorkspaceExecution",
      "listSignals",
      "getSignalTrend",
      "getSignal",
      "resolveSignal",
    ])
  })

  it("lets builder responses carry unlisted fields and keeps the others closed", () => {
    for (const operationId of builderIds) {
      const operation = operationRegistry.find(
        (candidate) => candidate.operationId === operationId
      )
      const status = String(operation?.response.status)
      expect(response(operationId, status), operationId).not.toContain(
        '"additionalProperties":false'
      )
    }
    expect(response("getRegressionRun", "200")).toContain(
      '"additionalProperties":false'
    )
  })

  it("documents the public error body on builder routes as on the others", () => {
    for (const operationId of ["startWorkflowExecution", "getRegressionRun"]) {
      const body = response(operationId, "404")
      expect(body, operationId).toContain('"required":["code","message"]')
      expect(body, operationId).not.toContain("statusCode")
    }
  })

  it("names the workspace ID under builder operations only", () => {
    for (const operation of documented) {
      if (builderIds.includes(operation.operationId)) continue
      expect(JSON.stringify(operation), operation.operationId).not.toContain(
        "workspaceId"
      )
    }
  })

  it("takes an optional, nullable draft version on a draft save", () => {
    const body = replaceWorkflowDraftOperation.request.body
    for (const version of [
      {},
      { expectedDraftUpdatedAt: null },
      { expectedDraftUpdatedAt: "2026-09-05T00:00:00.000Z" },
    ]) {
      expect(body.parse({ graph: {}, ...version })).toEqual({
        graph: {},
        ...version,
      })
    }
    expect(
      body.safeParse({ graph: {}, expectedDraftUpdatedAt: "yesterday" }).success
    ).toBe(false)
  })

  it("takes a knowledge step in a new version, and reads types it does not know", () => {
    const graph = (type: string) => ({
      version: 1,
      trigger: { type: "manual" },
      entryNodeId: "find",
      nodes: [
        {
          id: "find",
          type,
          config: { knowledgeBase: "help-center", question: "Refunds?" },
        },
      ],
      edges: [],
    })
    const { body } = createWorkflowVersionOperation.request
    expect(body.parse({ graph: graph("knowledge") })).toEqual({
      graph: graph("knowledge"),
    })
    expect(body.safeParse({ graph: graph("later") }).success).toBe(false)

    const answer = {
      id: "version",
      workflowId: "workflow",
      version: 1,
      graph: graph("later"),
      contentHash: "hash",
      workflowContractRevisionId: null,
      message: null,
      publishedAt: null,
      createdAt: "2027-01-02T00:00:00.000Z",
    }
    expect(workflowVersionSchema.parse(answer)).toEqual(answer)
  })

  it("keeps the workflow graph schema in step with its type", () => {
    expectTypeOf<
      z.input<typeof workflowGraphSchema>
    >().toEqualTypeOf<WorkflowGraph>()
  })
})
