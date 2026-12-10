import type { WorkspaceExecutionWithWorkflow } from "@linealabs/protocol/resources"

export type {
  CountWorkspaceExecutionsQuery,
  ListWorkspaceExecutionsQuery,
  WorkspaceExecution,
  WorkspaceExecutionDetail,
  WorkspaceExecutionPage,
  WorkspaceExecutionStep,
  WorkspaceExecutionStepStatus,
  WorkspaceExecutionWithWorkflow,
} from "@linealabs/protocol/resources"

/**
 * A newest-first position: `since` for `executions.count`, or the `cursor` of an
 * unsorted `executions.list`. Not part of the public SDK surface.
 */
export function nextExecutionsCursor(
  row: Pick<WorkspaceExecutionWithWorkflow, "createdAt" | "id">
): string {
  return `${row.createdAt}_${row.id}`
}
