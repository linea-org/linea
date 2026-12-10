import type { Execution } from "@linealabs/protocol/resources"
import type { RequestOptions } from "../http/request-control.js"

export class ExecutionHandle {
  readonly id: string
  private execution: Execution

  constructor(
    execution: Execution,
    private readonly read: (
      executionId: string,
      options?: RequestOptions
    ) => Promise<Execution>
  ) {
    this.id = execution.id
    this.execution = execution
  }

  get current(): Execution {
    return this.execution
  }

  async refresh(options: RequestOptions = {}): Promise<Execution> {
    this.execution = await this.read(this.id, options)
    return this.execution
  }
}
