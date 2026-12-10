import { z } from "zod"
import { identifierSchema } from "../shared/identifier"
import { timestampSchema } from "../shared/timestamp"

/**
 * Every lifecycle state of an External Subject, in order: provisioned,
 * verified, disabled, erased.
 */
export const externalSubjectStatuses = [
  "provisioned",
  "verified",
  "disabled",
  "erased",
] as const

/** Zod enum of External Subject lifecycle states. */
export const externalSubjectStatusSchema = z.enum(externalSubjectStatuses)

const externalSubjectMetadataValueSchema = z.union([
  z.string().max(500),
  z.number().finite(),
  z.boolean(),
  z.null(),
])

/**
 * Zod schema for External Subject metadata: up to 20 fields, each a short
 * string, finite number, boolean or null.
 */
export const externalSubjectMetadataSchema = z
  .record(z.string().trim().min(1).max(64), externalSubjectMetadataValueSchema)
  .refine((metadata) => Object.keys(metadata).length <= 20, {
    message: "Metadata cannot contain more than 20 fields",
  })

/**
 * Zod schema for provisioning an External Subject from your identity
 * provider's subject string plus optional metadata.
 */
export const provisionExternalSubjectSchema = z.strictObject({
  issuerSubject: z.string().trim().min(1).max(500),
  metadata: externalSubjectMetadataSchema.default({}),
})

/**
 * Zod schema for an External Subject, Linea's record of one of your end users.
 */
export const externalSubjectSchema = z.strictObject({
  id: identifierSchema,
  issuerSubject: z.string().min(1),
  status: externalSubjectStatusSchema,
  metadata: externalSubjectMetadataSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

/**
 * Lifecycle state of an External Subject: `provisioned`, `verified`,
 * `disabled` or `erased`.
 */
export type ExternalSubjectStatus = z.infer<typeof externalSubjectStatusSchema>
/**
 * Caller-defined metadata on an External Subject, limited to 20 flat fields of
 * simple values.
 */
export type ExternalSubjectMetadata = z.infer<
  typeof externalSubjectMetadataSchema
>
/**
 * Body for provisioning an External Subject: `issuerSubject` identifies the
 * user in your identity provider.
 */
export type ProvisionExternalSubject = z.input<
  typeof provisionExternalSubjectSchema
>
/**
 * Linea's record of one of your end users, keyed by the subject string your
 * identity provider issues.
 */
export type ExternalSubject = z.infer<typeof externalSubjectSchema>
