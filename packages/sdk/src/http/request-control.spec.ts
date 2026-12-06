import { describe, expect, it, vi } from "vitest"
import { abortable } from "./request-control.js"

describe("abortable", () => {
  it("observes the pending promise even when the signal is already aborted", async () => {
    const unhandled = vi.fn()
    process.on("unhandledRejection", unhandled)
    try {
      const controller = new AbortController()
      controller.abort()
      const pending = Promise.reject(new Error("fetch rejected for the abort"))
      await expect(abortable(pending, controller.signal)).rejects.toMatchObject(
        { name: "AbortError" }
      )
      await new Promise((resolve) => setImmediate(resolve))
      await new Promise((resolve) => setImmediate(resolve))
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off("unhandledRejection", unhandled)
    }
  })

  it("observes the pending promise when it rejects after the abort won", async () => {
    const unhandled = vi.fn()
    process.on("unhandledRejection", unhandled)
    try {
      const controller = new AbortController()
      let rejectPending: (reason: Error) => void = () => undefined
      const pending = new Promise<never>((_resolve, reject) => {
        rejectPending = reject
      })
      const raced = abortable(pending, controller.signal)
      controller.abort()
      await expect(raced).rejects.toMatchObject({ name: "AbortError" })
      rejectPending(new Error("late"))
      await new Promise((resolve) => setImmediate(resolve))
      await new Promise((resolve) => setImmediate(resolve))
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off("unhandledRejection", unhandled)
    }
  })
})
