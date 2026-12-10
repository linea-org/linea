import type { OperationDefinition } from "./operation"

/**
 * Says how the SDK covers an operation: the import path, client and method, or
 * a `reason` it has no SDK method.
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
 * Documentation attached to an operation: purpose, intended caller,
 * idempotency, rate limit, pagination and event behaviour, plus its SDK
 * coverage.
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
 * An `OperationDefinition` joined with its `OperationMetadata`, as stored in
 * the registry.
 */
export type RegisteredOperation = OperationDefinition & OperationMetadata

/**
 * Combines an operation definition with its documentation metadata into a
 * `RegisteredOperation`. Used to build the registry.
 */
export function registerOperation(
  operation: OperationDefinition,
  metadata: OperationMetadata
): RegisteredOperation {
  return { ...operation, ...metadata }
}
