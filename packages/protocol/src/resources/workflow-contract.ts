import { z } from "zod"
import {
  environmentIdSchema,
  identifierSchema,
  workflowContractIdSchema,
  workflowIdSchema,
} from "../shared/identifier"
import { jsonValueSchema } from "../shared/json-value"
import { timestampSchema } from "../shared/timestamp"

/** Zod schema for a JSON Schema document, stored as a plain JSON object. */
export const jsonSchemaDocumentSchema = z.record(z.string(), jsonValueSchema)

/**
 * Zod schema for one revision of a Workflow Contract, the input and output
 * JSON Schemas a Workflow promises to honour.
 */
export const workflowContractRevisionSchema = z.strictObject({
  id: workflowContractIdSchema,
  workflowId: workflowIdSchema,
  revision: z.number().int().positive(),
  inputSchema: jsonSchemaDocumentSchema,
  outputSchema: jsonSchemaDocumentSchema,
  createdAt: timestampSchema,
})

/**
 * Zod schema for the binding that attaches a Workflow version and contract
 * revision to an Environment, with start permissions.
 */
export const environmentWorkflowBindingSchema = z.strictObject({
  id: identifierSchema,
  environmentId: environmentIdSchema,
  applicationId: identifierSchema,
  workflowVersionId: identifierSchema,
  workflowId: workflowIdSchema,
  workflowContractRevisionId: workflowContractIdSchema,
  allowBackendStart: z.boolean(),
  allowEndUserStart: z.boolean(),
  enabled: z.boolean(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

/** A JSON Schema document represented as a JSON object. */
export type JsonSchemaDocument = z.infer<typeof jsonSchemaDocumentSchema>
/**
 * One revision of a Workflow's input and output contract. Revisions only
 * increase.
 */
export type WorkflowContractRevision = z.infer<
  typeof workflowContractRevisionSchema
>
/**
 * Attaches a Workflow version to an Environment and says whether backends and
 * end users may start it.
 */
export type EnvironmentWorkflowBinding = z.infer<
  typeof environmentWorkflowBindingSchema
>
