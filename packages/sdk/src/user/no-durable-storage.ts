export const noDurableStorage =
  "LineaUserClient has no durable storage in this runtime: pass both storage and proofKeys"

/** Whether state and proof keys have somewhere to live: IndexedDB, or both injected stores. */
export function hasDurableStorage(options: {
  storage?: unknown
  proofKeys?: unknown
}): boolean {
  return (
    typeof indexedDB !== "undefined" ||
    (options.storage !== undefined && options.proofKeys !== undefined)
  )
}
