/** A fetch that never answers and, like a real one, rejects with the signal's reason on abort. */
export function hangUntilAborted(
  signal: AbortSignal | null | undefined
): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener(
      "abort",
      // The reason is whatever the aborter passed, so it need not be an Error.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      () => reject(signal.reason),
      { once: true }
    )
  })
}
