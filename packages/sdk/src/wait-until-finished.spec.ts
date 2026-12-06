import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { hangUntilAborted } from "./test-support/hang-until-aborted.js"
import { LineaTimeoutError } from "./http/errors.js"
import { waitUntilFinished } from "./wait-until-finished.js"

type Read = (signal: AbortSignal) => Promise<{ status: string }>

describe("waitUntilFinished", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("aborts the read still in flight when the wait times out", async () => {
    let readSignal: AbortSignal | undefined
    const read = vi.fn<Read>((signal) => {
      readSignal = signal
      return hangUntilAborted(signal)
    })
    const pending = waitUntilFinished("exec-1", read, (v) => v.status, {
      timeoutMs: 1_000,
    }).then(
      () => undefined,
      (error: unknown) => error
    )
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await pending).toBeInstanceOf(LineaTimeoutError)
    expect(readSignal?.aborted).toBe(true)
  })

  it("reports the last status it read when a later read is cut off", async () => {
    const read = vi
      .fn<Read>()
      .mockResolvedValueOnce({ status: "running" })
      .mockImplementation(hangUntilAborted)
    const pending = waitUntilFinished("exec-1", read, (v) => v.status, {
      intervalMs: 100,
      timeoutMs: 1_000,
    }).then(
      () => undefined,
      (error: unknown) => error
    )
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await pending).toMatchObject({ status: "running" })
  })

  it("aborts the in-flight read and rejects with the abort reason when the caller aborts", async () => {
    let readSignal: AbortSignal | undefined
    const read = vi.fn<Read>((signal) => {
      readSignal = signal
      return hangUntilAborted(signal)
    })
    const controller = new AbortController()
    const pending = waitUntilFinished("exec-1", read, (v) => v.status, {
      signal: controller.signal,
    }).then(
      () => undefined,
      (error: unknown) => error
    )
    await vi.advanceTimersByTimeAsync(10)
    controller.abort()
    expect(await pending).toMatchObject({ name: "AbortError" })
    expect(readSignal?.aborted).toBe(true)
  })

  it("stops polling when the caller aborts between reads", async () => {
    const read = vi.fn<Read>().mockResolvedValue({ status: "running" })
    const controller = new AbortController()
    const pending = waitUntilFinished("exec-1", read, (v) => v.status, {
      intervalMs: 1_000,
      signal: controller.signal,
    }).then(
      () => undefined,
      (error: unknown) => error
    )
    await vi.advanceTimersByTimeAsync(10)
    controller.abort()
    expect(await pending).toMatchObject({ name: "AbortError" })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("gives every poll its own live signal and resolves once finished", async () => {
    const signals: AbortSignal[] = []
    const read = vi.fn<Read>((signal) => {
      signals.push(signal)
      return Promise.resolve({
        status: signals.length < 3 ? "running" : "succeeded",
      })
    })
    const pending = waitUntilFinished("exec-1", read, (v) => v.status, {
      intervalMs: 100,
    })
    await vi.advanceTimersByTimeAsync(500)
    await expect(pending).resolves.toEqual({ status: "succeeded" })
    expect(signals).toHaveLength(3)
    expect(signals.every((signal) => !signal.aborted)).toBe(true)
  })
})
