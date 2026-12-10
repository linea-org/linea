import { z } from "zod"
import {
  environmentIdSchema,
  identifierSchema,
  workflowContractIdSchema,
  workflowIdSchema,
} from "../shared/identifier"
import { jsonValueSchema } from "../shared/json-value"
import { timestampSchema } from "../shared/timestamp"

/** Validates a {@link JsonSchemaDocument}. */
export const jsonSchemaDocumentSchema = z.record(z.string(), jsonValueSchema)

/** Validates a {@link WorkflowContractRevision}. */
export const workflowContractRevisionSchema = z.strictObject({
  id: workflowContractIdSchema,
  workflowId: workflowIdSchema,
  revision: z.number().int().positive(),
  inputSchema: jsonSchemaDocumentSchema,
  outputSchema: jsonSchemaDocumentSchema,
  createdAt: timestampSchema,
})

/** Validates an {@link EnvironmentWorkflowBinding}. */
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

/** A JSON Schema document, held as a plain JSON object. */
export type JsonSchemaDocument = z.infer<typeof jsonSchemaDocumentSchema>
/**
 * One revision of the input and output JSON Schemas a Workflow promises to
 * honour.
 */
export type WorkflowContractRevision = z.infer<
  typeof workflowContractRevisionSchema
>
/**
 * Makes a Workflow version, with a contract revision, available in an
 * Environment and sets whether backends and end users may start it.
 */
export type EnvironmentWorkflowBinding = z.infer<
  typeof environmentWorkflowBindingSchema
>
