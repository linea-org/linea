import { z } from "zod"

/**
 * What a node in a Workflow graph does, such as `http`, `ai`, `approval` or
 * `branch`.
 */
export type WorkflowNodeType =
  | "start"
  | "end"
  | "http"
  | "connector"
  | "transform"
  | "branch"
  | "ai"
  | "agent"
  | "extract"
  | "evaluator"
  | "approval"
  | "memory"
  | "wait"
  | "datetime"
  | "filter"
  | "merge"
  | "variables"

/**
 * One step in a {@link WorkflowGraph}: its `id`, its {@link WorkflowNodeType}
 * and the `config` that type reads.
 */
export type WorkflowNode = {
  id: string
  type: WorkflowNodeType
  config?: Record<string, unknown>
  position?: { x: number; y: number }
}

/**
 * An HTTP tool an `ai` node's model can call. `url` must use `https`, and
 * `parameters` is the JSON Schema of the arguments.
 */
export type AiNodeTool = {
  name: string
  url: string
  description?: string
  parameters?: Record<string, unknown>
  /** Defaults to `GET`. */
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  /** Lets the model repeat a call with the same arguments, to poll. */
  allowRepeatedCalls?: boolean
}

/** An MCP server whose tools an `ai` node's model can call. */
export type AiNodeMcpServer = {
  /** 1 to 20 letters, digits or `-`, unique in the node. */
  name: string
  url: string
  /** Header name to the name of an Environment Secret. */
  headers?: Record<string, string>
  /** Left out, every tool the server lists is offered. */
  tools?: string[]
  /** Tool name to the hash of the definition you approved. */
  pins?: Record<string, string>
  /** What a step does when no tool is approved. Defaults to `fail`. */
  noApprovedTools?: "fail" | "skip" | "auto-approve"
}

/** When to retry a failed step. A retried model call can be billed twice. */
export type NodeRetryPolicy = {
  /** From 1 to 5, the first attempt included. */
  maxAttempts: number
  backoff: { type: "fixed" | "exponential"; delayMs: number }
  timeoutMs?: number
}

/** The `config` of an `ai` node: one model call, with optional tools. */
export type AiNodeConfig = {
  /** The model's id, such as `claude-sonnet-5`. */
  model: string
  prompt: string
  systemPrompt?: string
  tools?: AiNodeTool[]
  /** Up to 5. */
  mcpServers?: AiNodeMcpServer[]
  /** How many rounds of tool calls, up to 25. */
  maxIterations?: number
  /** Output tokens per model call, reasoning included, up to 32768. */
  maxTokens?: number
  /** Dot-path into the step's input to the issuer subject whose memory to recall. */
  memorySubjectPath?: string
  memoryNamespace?: string
  retryPolicy?: NodeRetryPolicy
}

/**
 * A {@link WorkflowNode} of type `ai`. Declare one, or write
 * `satisfies AiWorkflowNode`, to have TypeScript check its `config`.
 */
export type AiWorkflowNode = Omit<WorkflowNode, "type" | "config"> & {
  type: "ai"
  config: AiNodeConfig
}

/**
 * A link between two node ids in a {@link WorkflowGraph}. `condition` picks
 * the branch an edge belongs to.
 */
export type WorkflowEdge = {
  from: string
  to: string
  condition?: string
}

/**
 * What starts a Workflow: `manual`, a `schedule` with cron and timezone, a
 * `webhook` or the `api`.
 */
export type WorkflowTrigger =
  | { type: "manual" }
  | { type: "schedule"; cron: string; timezone: string }
  | { type: "webhook" }
  | { type: "api" }

/**
 * The runnable definition of a Workflow: its trigger, entry node, nodes and
 * edges.
 */
export type WorkflowGraph = {
  version: 1
  trigger: WorkflowTrigger
  entryNodeId: string
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

/**
 * A Workflow's identity and its draft. What runs is the published {@link
 * WorkflowVersion}, referenced by `publishedVersionId`.
 */
export type Workflow = {
  id: string
  workspaceId: string
  applicationId: string
  name: string
  slug: string
  description: string | null
  publishedVersionId: string | null
  draftGraph: Record<string, unknown> | null
  draftUpdatedAt: string | null
  archivedAt: string | null
  scratch: boolean
  createdAt: string
  updatedAt: string
}

/**
 * An immutable snapshot of a Workflow's graph, numbered per Workflow.
 * `publishedAt` is null until it is published.
 */
export type WorkflowVersion = {
  id: string
  workflowId: string
  version: number
  graph: WorkflowGraph
  contentHash: string
  workflowContractRevisionId: string | null
  message: string | null
  publishedAt: string | null
  createdAt: string
}

/** Validates a {@link WorkflowGraph} before it is saved as a version. */
export const workflowGraphSchema = z.object({
  version: z.literal(1),
  trigger: z.discriminatedUnion("type", [
    z.object({ type: z.literal("manual") }),
    z.object({
      type: z.literal("schedule"),
      cron: z.string(),
      timezone: z.string(),
    }),
    z.object({ type: z.literal("webhook") }),
    z.object({ type: z.literal("api") }),
  ]),
  entryNodeId: z.string().min(1),
  nodes: z
    .array(
      z.object({
        id: z.string().min(1),
        type: z.enum([
          "start",
          "end",
          "http",
          "connector",
          "transform",
          "branch",
          "ai",
          "agent",
          "extract",
          "evaluator",
          "approval",
          "memory",
          "wait",
          "datetime",
          "filter",
          "merge",
          "variables",
        ]),
        config: z.record(z.string(), z.unknown()).optional(),
        position: z.object({ x: z.number(), y: z.number() }).optional(),
      })
    )
    .min(1),
  edges: z.array(
    z.object({
      from: z.string().min(1),
      to: z.string().min(1),
      condition: z.string().optional(),
    })
  ),
}) satisfies z.ZodType<WorkflowGraph>

/** Validates a {@link Workflow} returned by the API. */
export const workflowSchema = z.object({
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

/** Validates a {@link WorkflowVersion} returned by the API. */
export const workflowVersionSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  version: z.number().int(),
  // Node types are not checked on the way out, so a new one does not break an installed SDK.
  graph: z.looseObject({
    nodes: z.array(z.looseObject({ id: z.string(), type: z.string() })),
    edges: z.array(z.looseObject({ from: z.string(), to: z.string() })),
  }),
  contentHash: z.string(),
  workflowContractRevisionId: z.string().nullable(),
  message: z.string().nullable(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
})
