"use client"

import { useEffect, useState, useSyncExternalStore } from "react"

const never = () => () => undefined

/** False on the server and for the first render in the browser, which cannot know the reader's time zone. */
export function useIsInBrowser(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false
  )
}

/** The current time, updated while `isRunning`. */
export function useNow(intervalMs: number, isRunning: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!isRunning) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs, isRunning])
  return now
}

/** The time in the reader's locale, with the date when it is not today. */
export function formatTime(iso: string): string {
  const date = new Date(iso)
  const isToday = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(undefined, {
    ...(isToday ? undefined : { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
  })
}

/** Minutes and seconds, such as `0:41`, or hours too, such as `1:02:09`. */
export function formatElapsed(durationMs: number): string {
  const seconds = Math.max(0, Math.floor(durationMs / 1_000))
  const pad = (value: number) => String(value).padStart(2, "0")
  const hours = Math.floor(seconds / 3_600)
  const minutes = Math.floor(seconds / 60) % 60
  const rest = pad(seconds % 60)
  return hours > 0 ? `${hours}:${pad(minutes)}:${rest}` : `${minutes}:${rest}`
}
