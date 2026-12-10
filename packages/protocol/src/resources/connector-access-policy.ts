import { z } from "zod"
import { connectionProviderSchema, connectionScopeSchema } from "./connection"
/** Zod schema for a GitHub repository, as an `owner` and `repository` name. */
export const githubRepositoryTargetSchema = z.object({
  owner: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9_.-]+$/)
    .refine((value) => value !== "." && value !== "..")
    .transform((value) => value.toLowerCase()),
  repository: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9_.-]+$/)
    .refine((value) => value !== "." && value !== "..")
    .transform((value) => value.toLowerCase()),
})

/**
 * Returns true when `target` is a repository in the allow-list. Owner and
 * repository are compared case-insensitively; an undefined list or a malformed
 * target allows nothing.
 */
export function githubRepositoryAllowed(
  allowedRepositories:
    readonly z.infer<typeof githubRepositoryTargetSchema>[] | undefined,
  target: unknown
): boolean {
  const parsed = githubRepositoryTargetSchema.safeParse(target)
  return (
    parsed.success &&
    (allowedRepositories ?? []).some(
      ({ owner, repository }) =>
        owner.toLowerCase() === parsed.data.owner &&
        repository.toLowerCase() === parsed.data.repository
    )
  )
}

/**
 * Zod schema for a connector access policy: per provider, the action families,
 * allowed repositories and maximum scopes an Execution may use.
 */
export const connectorAccessPolicySchema = z.strictObject({
  providers: z
    .array(
      z.strictObject({
        provider: connectionProviderSchema,
        actionFamilies: z
          .array(connectionProviderSchema)
          .min(1)
          .max(50)
          .transform((values) =>
            [...new Set(values)].sort((left, right) =>
              left.localeCompare(right)
            )
          ),
        allowedRepositories: z
          .array(githubRepositoryTargetSchema)
          .max(100)
          .optional(),
        maxScopes: z
          .array(connectionScopeSchema)
          .min(1)
          .max(50)
          .transform((values) =>
            [...new Set(values)].sort((left, right) =>
              left.localeCompare(right)
            )
          ),
      })
    )
    .max(20)
    .refine(
      (providers) =>
        new Set(providers.map(({ provider }) => provider)).size ===
        providers.length,
      "Provider entries must be unique"
    ),
})

/**
 * Rules limiting what Executions may do through each provider's Connection.
 * One entry per provider.
 */
export type ConnectorAccessPolicy = z.infer<typeof connectorAccessPolicySchema>
