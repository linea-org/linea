function renderPath(path: readonly unknown[]): string {
  if (path.length === 0) return "response body"
  let rendered = ""
  for (const segment of path) {
    if (typeof segment === "number") rendered += `[${segment}]`
    else rendered += rendered === "" ? String(segment) : `.${String(segment)}`
  }
  return rendered
}

/** Describes the first validation issue on `cause` as `path: message`, or "" when it has none. */
export function firstIssueSummary(cause: unknown): string {
  if (typeof cause !== "object" || cause === null) return ""
  const issues = (cause as { issues?: unknown }).issues
  if (!Array.isArray(issues)) return ""
  const first: unknown = issues[0]
  if (typeof first !== "object" || first === null) return ""
  const { path, message } = first as { path?: unknown; message?: unknown }
  if (!Array.isArray(path) || typeof message !== "string") return ""
  return `${renderPath(path)}: ${message}`
}

export function withIssueSummary(message: string, cause: unknown): string {
  const summary = firstIssueSummary(cause)
  return summary === "" ? message : `${message} (${summary})`
}
