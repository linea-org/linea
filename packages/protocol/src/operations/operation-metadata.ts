import type { OperationDefinition } from "./operation"

/**
 * Where the SDK exposes an operation (import path, client and method), or the
 * `reason` it does not.
 */
export type OperationSdkCoverage =
  | {
      readonly importPath: "@linealabs/sdk/server" | "@linealabs/sdk/user"
      readonly client:
        "LineaEnvironment" | "LineaUser" | "Linea" | "LineaOperator"
      readonly method: string
    }
  | { readonly reason: string }

/**
 * Prose about an operation: purpose, intended caller, idempotency, rate limit,
 * pagination, events and SDK coverage.
 */
export type OperationMetadata = {
  readonly purpose: string
  readonly caller: string
  readonly idempotency: string
  readonly rateLimit: string
  readonly pagination: string
  readonly events: string
  readonly sdk: OperationSdkCoverage
}

/**
 * An {@link OperationDefinition} together with its {@link OperationMetadata},
 * as the registry stores it.
 */
export type RegisteredOperation = OperationDefinition & OperationMetadata

/** Attaches documentation metadata to an operation for the registry. */
export function registerOperation(
  operation: OperationDefinition,
  metadata: OperationMetadata
): RegisteredOperation {
  return { ...operation, ...metadata }
}
