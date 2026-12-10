import { z } from "zod"
import { identifierSchema } from "../shared/identifier"

/** Validates a {@link ResourceType}. */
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

/** Validates a {@link ResourceReference}. */
export const resourceReferenceSchema = z.strictObject({
  id: identifierSchema,
  type: resourceTypeSchema,
})

/**
 * Kind of resource a {@link ResourceReference} points at, such as `execution`
 * or `connection`.
 */
export type ResourceType = z.infer<typeof resourceTypeSchema>
/**
 * Points at another resource by `id` and `type`, where a payload names a
 * resource without embedding it.
 */
export type ResourceReference = z.infer<typeof resourceReferenceSchema>
