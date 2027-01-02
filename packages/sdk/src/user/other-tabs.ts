// How often to look where tabs cannot message each other.
const lookEveryMs = 2_000

function openChannel(name: string): BroadcastChannel | undefined {
  // Only a page has other tabs, and elsewhere an open channel can keep the process alive.
  if (typeof document === "undefined") return undefined
  try {
    return new BroadcastChannel(name)
  } catch {
    return undefined
  }
}

/** Tells the other tabs to look at the stored session again. They read it themselves, so the message says nothing about the user. */
export function tellOtherTabs(name: string): void {
  const channel = openChannel(name)
  channel?.postMessage("session")
  channel?.close()
}

/** Calls `look` when another tab may have changed the stored session, also while this page makes no calls. Returns a function that stops it. */
export function watchOtherTabs(name: string, look: () => void): () => void {
  if (typeof document === "undefined") return () => undefined
  const channel = openChannel(name)
  const timer = channel ? undefined : setInterval(look, lookEveryMs)
  channel?.addEventListener("message", look)
  // A page that was frozen or kept for the back button may have missed the message.
  const onVisibility = () => {
    if (document.visibilityState === "visible") look()
  }
  document.addEventListener("visibilitychange", onVisibility)
  return () => {
    channel?.close()
    clearInterval(timer)
    document.removeEventListener("visibilitychange", onVisibility)
  }
}

/** Runs `task` in one tab at a time, where the browser can. */
export function oneTabAtATime<T>(
  name: string,
  signal: AbortSignal,
  task: () => Promise<T>
): Promise<T> {
  // Elsewhere one process can serve many users, who must not wait for each other.
  if (typeof document === "undefined" || !globalThis.navigator?.locks)
    return task()
  return navigator.locks.request(name, { signal }, task)
}
