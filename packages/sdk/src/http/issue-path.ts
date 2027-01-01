function appendKey(path: string, key: PropertyKey): string {
  if (typeof key === "number") return `${path}[${key}]`
  return path ? `${path}.${String(key)}` : String(key)
}

/** Writes a schema's path the way `PublicIssue.path` reads, as in `input.items[0].name`. */
export function formatIssuePath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((text, key) => appendKey(text, key), "")
}
