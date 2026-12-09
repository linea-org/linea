// Everything the server cannot start without, with where a developer finds it.
export const requiredEnvironment: readonly (readonly [string, string])[] = [
  ["LINEA_ENVIRONMENT_ID", "the Environment ID, shown in the Linea UI"],
  [
    "LINEA_ENVIRONMENT_KEY",
    "an Environment key (Environment > Keys) with subjects:provision, executions:start and executions:read; server-side only",
  ],
  [
    "LINEA_AGENT_ID",
    "the ID of the published Agent deployed to that Environment (Agent > Deployment)",
  ],
  [
    "LINEA_WORKSPACE_SLUG",
    "your workspace slug from the Linea URL, used for the Developer view link",
  ],
  [
    "DEMO_END_USER_SUBJECT",
    "the End User's identity at your identity provider, for example demo-user",
  ],
  [
    "DEMO_ACCESS_CODE",
    "a random code of at least 16 characters that visitors type to sign in",
  ],
  [
    "ALLOWED_REPOSITORIES",
    "comma-separated owner/name repositories visitors may target, for example acme/demo",
  ],
]

export function missingEnvironmentMessage(
  env: NodeJS.ProcessEnv
): string | undefined {
  const missing = requiredEnvironment.filter(([name]) => !env[name])
  if (missing.length === 0) return undefined
  return [
    "The company app example needs a Linea Environment, a published Agent and a GitHub Connection before it can start.",
    "These values are not set:",
    ...missing.map(([name, where]) => `  ${name}  ${where}`),
    "",
    "The Linea SDK packages are not published yet and the hosted API is early access, so there is no local stand-in for these.",
    "See examples/company-app/README.md (Prerequisites and Run) for every step.",
  ].join("\n")
}
