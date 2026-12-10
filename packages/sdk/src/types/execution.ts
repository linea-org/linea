import type { WorkspaceExecutionWithWorkflow } from "@linealabs/protocol/resources"

/** Query for `executions.countNew`. */
export type { CountNewWorkspaceExecutions as CountNewExecutionsParams } from "@linealabs/protocol/resources"
/** Query for `executions.list`. */
export type { ListWorkspaceExecutions as ListExecutionsParams } from "@linealabs/protocol/resources"
/** Workspace execution row. `costMicros` is a decimal string, not a number. */
export type { WorkspaceExecution as Execution } from "@linealabs/protocol/resources"
/** Execution plus steps. Nested agents are omitted from this view. */
export type { WorkspaceExecutionDetail as ExecutionDetail } from "@linealabs/protocol/resources"
/** Page of workspace executions (`hasMore`, `nextCursor`, `changed`). */
export type { WorkspaceExecutionPage } from "@linealabs/protocol/resources"
/** Status of one execution step. */
export type { WorkspaceExecutionStepStatus as ExecutionStepStatus } from "@linealabs/protocol/resources"
/** One step of a workspace execution. `costMicros` is a decimal string. */
export type { WorkspaceExecutionStep as ExecutionStep } from "@linealabs/protocol/resources"
/** Execution row joined with workflow name and slug. */
export type { WorkspaceExecutionWithWorkflow as ExecutionWithWorkflow } from "@linealabs/protocol/resources"

/**
 * A newest-first position: `since` for `countNew`, or the `cursor` of an
 * unsorted `list`. Not part of the public SDK surface.
 */
export function nextExecutionsCursor(
  row: Pick<WorkspaceExecutionWithWorkflow, "createdAt" | "id">
): string {
  return `${row.createdAt}_${row.id}`
}
