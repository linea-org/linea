import { z } from "zod"
import type { OperationDefinition } from "./operation"

/**
 * How far a call can be undone: `read` changes nothing, `write_reversible` is
 * undone through the API or by expiry, `write_irreversible` cannot be.
 *
 * Use `write_irreversible` when unsure, as policies treat it most cautiously,
 * and when a call consumes a single-use value or sends something outside Linea.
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
 * What the OpenAPI file and route reference say about an operation, beyond its
 * route and schemas.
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
 * Adds an operation's metadata for the registry; throws without a valid
 * `impact`.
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
