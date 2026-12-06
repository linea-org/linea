import type { PublicExecution } from "@linealabs/protocol/resources"
import type { RequestOptions } from "../http/request-control.js"

export class LineaExecutionHandle {
  readonly id: string
  private execution: PublicExecution

  constructor(
    execution: PublicExecution,
    private readonly read: (
      executionId: string,
      options?: RequestOptions
    ) => Promise<PublicExecution>
  ) {
    this.id = execution.id
    this.execution = execution
  }

  get current(): PublicExecution {
    return this.execution
  }

  async refresh(options: RequestOptions = {}): Promise<PublicExecution> {
    this.execution = await this.read(this.id, options)
    return this.execution
  }
}
