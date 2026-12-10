import { z } from "zod"
import { connectionSchema } from "./connection"

/**
 * Zod schema for the permissions requested for a GitHub App installation:
 * read-only `metadata` plus `issues` or `pull_requests` access.
 */
export const githubInstallationPermissionsSchema = z
  .strictObject({
    metadata: z.literal("read"),
    issues: z.enum(["read", "write"]).optional(),
    pull_requests: z.enum(["read", "write"]).optional(),
  })
  .refine(
    (permissions) =>
      permissions.issues !== undefined ||
      permissions.pull_requests !== undefined,
    "Select issue or pull request permissions"
  )

/**
 * Zod schema for creating an Environment-owned Connection from a GitHub App
 * installation.
 */
export const createGithubInstallationConnectionSchema = z.strictObject({
  appClientId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_.-]+$/),
  installationId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  privateKey: z.string().min(1).max(20000),
  permissions: githubInstallationPermissionsSchema,
})

/**
 * Zod schema for naming the External Subject that is granted access or
 * assigned as reviewer.
 */
export const connectionSubjectAuthorizationSchema = z.strictObject({
  externalSubjectId: z.uuid(),
})

/**
 * Zod schema for one grant or reviewer assignment: its id, subject and when it
 * was created or revoked.
 */
export const connectionAuthorityRecordSchema = z.strictObject({
  id: z.uuid(),
  externalSubjectId: z.uuid(),
  createdAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable(),
})

/**
 * Zod schema for the grants and reviewer assignments on a shared Connection.
 */
export const connectionAuthoritiesSchema = z.strictObject({
  grants: z.array(connectionAuthorityRecordSchema),
  reviewers: z.array(connectionAuthorityRecordSchema),
})

/** Zod schema for the list of shared Connections in an Environment. */
export const environmentConnectionsSchema = z.array(connectionSchema)

/**
 * Body for creating a shared Connection from a GitHub App installation: App
 * client id, installation id, private key and permissions.
 */
export type CreateGithubInstallationConnection = z.infer<
  typeof createGithubInstallationConnectionSchema
>
/** Requester grants and reviewer assignments on a shared Connection. */
export type ConnectionAuthorities = z.infer<typeof connectionAuthoritiesSchema>
/**
 * One grant or reviewer assignment on a shared Connection. `revokedAt` is null
 * while it is in force.
 */
export type ConnectionAuthorityRecord = z.infer<
  typeof connectionAuthorityRecordSchema
>
