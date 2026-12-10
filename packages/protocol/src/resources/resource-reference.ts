import { z } from "zod"
import { identifierSchema } from "../shared/identifier"

/**
 * Zod enum of the resource kinds a `ResourceReference` can point at, such as
 * `execution` or `connection`.
 */
export const resourceTypeSchema = z.enum([
  "environment",
  "workflow_contract",
  "external_subject",
  "conversation",
  "execution",
  "approval_request",
  "decision",
  "action_intent",
  "connection",
])

/** Zod schema for a typed pointer to another resource, `{ id, type }`. */
export const resourceReferenceSchema = z.strictObject({
  id: identifierSchema,
  type: resourceTypeSchema,
})

/** Kind of resource a reference points at, for example `"execution"`. */
export type ResourceType = z.infer<typeof resourceTypeSchema>
/**
 * Typed pointer to a resource by `id` and `type`, used where a payload names a
 * resource without embedding it.
 */
export type ResourceReference = z.infer<typeof resourceReferenceSchema>
