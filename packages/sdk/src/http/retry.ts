export const retryableStatuses = new Set([429, 502, 503, 504])
export const maximumAttempts = 3
const maximumRetryDelay = 30_000

/** `Retry-After` is honoured exactly, because the server chose it. The computed backoff is
 * spread over [base/2, base] so clients that failed together do not retry together, while still
 * waiting at least half the intended time. */
export function retryDelay(
  retryAfter: string | null | undefined,
  attempt: number
): number {
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds))
      return Math.min(maximumRetryDelay, Math.max(0, seconds * 1000))
  }
  const base = Math.min(maximumRetryDelay, 100 * 2 ** (attempt - 1))
  return base / 2 + (Math.random() * base) / 2
}
