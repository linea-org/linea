/** Options every server-only client accepts. */
export type ServerOnlyOptions = {
  /** Server clients hold a long-lived credential and refuse to be constructed in a browser. Set
   * this only for a local tool or test harness that really does run there. */
  dangerouslyAllowBrowser?: boolean
  /** Sends every request instead of the global `fetch`, for a proxy, tracing or a test. */
  fetch?: typeof fetch
}

function isBrowser(): boolean {
  return (
    typeof window !== "undefined" &&
    window.document !== undefined &&
    typeof navigator !== "undefined"
  )
}

export function assertServerRuntime(
  clientName: string,
  options: ServerOnlyOptions
): void {
  if (options.dangerouslyAllowBrowser === true || !isBrowser()) return
  throw new Error(
    `${clientName} is for server-side code and cannot be constructed in a browser. ` +
      "Use @linealabs/sdk/user in client code, or pass dangerouslyAllowBrowser: true if this runtime is not a public page."
  )
}
