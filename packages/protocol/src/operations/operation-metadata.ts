import { z } from "zod"
import type { OperationDefinition } from "./operation"

/**
 * Validates how far a call can be undone: `read` changes nothing,
 * `write_reversible` can be undone through the API or by expiry, and
 * `write_irreversible` cannot.
 *
 * Use `write_irreversible` when unsure, because a policy treats it as the most
 * cautious class. An operation that consumes a single-use value, or sends
 * something outside Linea, is `write_irreversible`.
 */
export const operationImpactSchema = z.enum([
  "read",
  "write_reversible",
  "write_irreversible",
])

/** Every {@link OperationImpact}, from least to most impact. */
export const operationImpacts = operationImpactSchema.options

/** How far a call can be undone; see {@link operationImpactSchema}. */
export type OperationImpact = z.infer<typeof operationImpactSchema>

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
 * Prose about an operation: purpose, intended caller, impact, idempotency, rate
 * limit, pagination, events and SDK coverage. `impact` is the only field a
 * program reads; the rest is documentation.
 */
export type OperationMetadata = {
  readonly purpose: string
  readonly impact: OperationImpact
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

/**
 * Attaches documentation metadata to an operation for the registry. Throws if
 * `metadata.impact` is missing or not an {@link OperationImpact}, so an
 * operation cannot be registered without declaring one.
 */
export function registerOperation(
  operation: OperationDefinition,
  metadata: OperationMetadata
): RegisteredOperation {
  if (!operationImpactSchema.safeParse(metadata.impact).success) {
    throw new Error(
      `Operation ${operation.operationId} must declare an impact: ${operationImpacts.join(", ")}`
    )
  }
  return { ...operation, ...metadata }
}
