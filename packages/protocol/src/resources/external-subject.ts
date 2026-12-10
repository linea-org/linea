import { z } from "zod"
import { identifierSchema } from "../shared/identifier"
import { timestampSchema } from "../shared/timestamp"

/** Every {@link ExternalSubjectStatus}, in lifecycle order. */
export const externalSubjectStatuses = [
  "provisioned",
  "verified",
  "disabled",
  "erased",
] as const

/** Validates an {@link ExternalSubjectStatus}. */
export const externalSubjectStatusSchema = z.enum(externalSubjectStatuses)

const externalSubjectMetadataValueSchema = z.union([
  z.string().max(500),
  z.number().finite(),
  z.boolean(),
  z.null(),
])

/** Validates a value as {@link ExternalSubjectMetadata}. */
export const externalSubjectMetadataSchema = z
  .record(z.string().trim().min(1).max(64), externalSubjectMetadataValueSchema)
  .refine((metadata) => Object.keys(metadata).length <= 20, {
    message: "Metadata cannot contain more than 20 fields",
  })

/** Validates a {@link ProvisionExternalSubject}. */
export const provisionExternalSubjectSchema = z.strictObject({
  issuerSubject: z.string().trim().min(1).max(500),
  metadata: externalSubjectMetadataSchema.default({}),
})

/** Validates an {@link ExternalSubject}. */
export const externalSubjectSchema = z.strictObject({
  id: identifierSchema,
  issuerSubject: z.string().min(1),
  status: externalSubjectStatusSchema,
  metadata: externalSubjectMetadataSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

/**
 * Where an External Subject is in its life: `provisioned`, `verified`,
 * `disabled` or `erased`.
 */
export type ExternalSubjectStatus = z.infer<typeof externalSubjectStatusSchema>
/**
 * Your own data on an External Subject: at most 20 fields, each a short
 * string, finite number, boolean or null.
 */
export type ExternalSubjectMetadata = z.infer<
  typeof externalSubjectMetadataSchema
>
/**
 * Registers a user by the `issuerSubject` your identity provider issues for
 * them, with optional metadata. Provisioning the same subject again returns
 * the existing record.
 */
export type ProvisionExternalSubject = z.input<
  typeof provisionExternalSubjectSchema
>
/**
 * Linea's record of one of your users, keyed by the subject string your
 * identity provider issues.
 */
export type ExternalSubject = z.infer<typeof externalSubjectSchema>
