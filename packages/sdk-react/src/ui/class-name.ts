export function className(...names: (string | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}
