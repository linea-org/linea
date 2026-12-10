import type { PublicExecution } from "@linealabs/protocol/resources"

/** Snapshot of an End-User execution plus a `refresh()` to reload it. */
export class LineaExecutionHandle {
  readonly id: string
  private execution: PublicExecution

  constructor(
    execution: PublicExecution,
    private readonly read: (executionId: string) => Promise<PublicExecution>
  ) {
    this.id = execution.id
    this.execution = execution
  }

  /** Last loaded execution, without a network round-trip. */
  get current(): PublicExecution {
    return this.execution
  }

  /** Reloads the execution from the API and updates `current`. */
  async refresh(): Promise<PublicExecution> {
    this.execution = await this.read(this.id)
    return this.execution
  }
}
