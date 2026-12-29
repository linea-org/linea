/** Writes a schema's path the way `PublicIssue.path` reads, as in `input.items[0].name`. */
export function formatIssuePath(path: readonly PropertyKey[]): string {
  return path.reduce<string>(
    (text, key) =>
      typeof key === "number"
        ? `${text}[${key}]`
        : `${text ? `${text}.` : ""}${String(key)}`,
    ""
  )
}
