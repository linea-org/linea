import { z } from "zod"
import { identifierSchema } from "../shared/identifier"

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

export const resourceReferenceSchema = z.strictObject({
  id: identifierSchema,
  type: resourceTypeSchema,
})

export type ResourceType = z.infer<typeof resourceTypeSchema>
export type ResourceReference = z.infer<typeof resourceReferenceSchema>
