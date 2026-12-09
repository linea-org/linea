import {
  signalDetailSchema,
  signalSchema,
  signalSummarySchema,
  signalTrendPointSchema,
  workspaceExecutionDetailSchema,
  workspaceExecutionPageSchema,
  workspaceExecutionSchema,
} from "@linealabs/protocol/resources"
import { z } from "zod"
import type { WorkflowGraph } from "../types/workflow.js"

const workflowSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  applicationId: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  publishedVersionId: z.string().nullable(),
  draftGraph: z.record(z.string(), z.unknown()).nullable(),
  draftUpdatedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  scratch: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

// The envelope is checked, not each node: the graph is the part the builder keeps extending.
const workflowGraphSchema = z.custom<WorkflowGraph>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    "nodes" in value &&
    Array.isArray(value.nodes) &&
    "edges" in value &&
    Array.isArray(value.edges)
)

const workflowVersionSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  version: z.number().int(),
  graph: workflowGraphSchema,
  contentHash: z.string(),
  workflowContractRevisionId: z.string().nullable(),
  message: z.string().nullable(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
})

type Route = {
  method: string
  /** `:name` stands for one path segment. */
  path: string
  schema: z.ZodType
}

// Literal segments come before `:name` ones that could also match them.
const routes: Route[] = [
  { method: "GET", path: "/workflows", schema: z.array(workflowSchema) },
  { method: "POST", path: "/workflows", schema: workflowSchema },
  { method: "GET", path: "/workflows/:id", schema: workflowSchema },
  { method: "PATCH", path: "/workflows/:id", schema: workflowSchema },
  { method: "PUT", path: "/workflows/:id/draft", schema: workflowSchema },
  {
    method: "GET",
    path: "/workflows/:id/versions",
    schema: z.array(workflowVersionSchema),
  },
  {
    method: "POST",
    path: "/workflows/:id/versions",
    schema: workflowVersionSchema,
  },
  {
    method: "GET",
    path: "/workflows/:id/versions/:versionId",
    schema: workflowVersionSchema,
  },
  {
    method: "GET",
    path: "/workflows/:id/executions",
    schema: z.array(workspaceExecutionSchema),
  },
  {
    method: "POST",
    path: "/workflows/:id/executions",
    schema: workspaceExecutionSchema,
  },
  {
    method: "GET",
    path: "/workspace/executions/:id",
    schema: workspaceExecutionDetailSchema,
  },
  { method: "GET", path: "/executions", schema: workspaceExecutionPageSchema },
  { method: "GET", path: "/executions/new-count", schema: z.number() },
  { method: "GET", path: "/signals", schema: z.array(signalSummarySchema) },
  {
    method: "GET",
    path: "/signals/trend",
    schema: z.array(signalTrendPointSchema),
  },
  { method: "GET", path: "/signals/:id", schema: signalDetailSchema },
  { method: "POST", path: "/signals/:id/resolve", schema: signalSchema },
]

const matchers = routes.map((route) => ({
  method: route.method,
  pattern: new RegExp(`^${route.path.replace(/:\w+/g, "[^/]+")}$`),
  schema: route.schema,
}))

/** The schema for the response to this request, or undefined for a route the SDK does not know. */
export function responseSchema(
  method: string,
  path: string
): z.ZodType | undefined {
  return matchers.find(
    (matcher) => matcher.method === method && matcher.pattern.test(path)
  )?.schema
}
