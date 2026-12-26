/** Every {@link ExecutionErrorCode}, in documentation order. */
export const executionErrorCodes = [
  "approval_rejected",
  "approval_timed_out",
  "connection_required",
  "connection_reauthorization_required",
  "connection_scope_insufficient",
  "action_failed",
  "action_outcome_unknown",
  "model_failed",
  "limit_exceeded",
  "configuration_invalid",
  "output_invalid",
  "authority_revoked",
  "step_failed",
  "internal_error",
  "execution_failed",
] as const

const knownCodes: ReadonlySet<string> = new Set(executionErrorCodes)

/**
 * Why an Execution failed, such as `approval_rejected`. Branch on it, never on
 * the message text. A later release can add codes, so treat one you do not know
 * as `execution_failed`.
 */
export type ExecutionErrorCode = (typeof executionErrorCodes)[number]

/** Whether this version of the SDK knows the Execution's `error.code`. */
export function isExecutionErrorCode(code: string): code is ExecutionErrorCode {
  return knownCodes.has(code)
}
