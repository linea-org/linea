import { afterEach, describe, expect, it, vi } from "vitest"

import { createUserStateStore } from "./state-store.js"

// Keeps a structured clone of each value, as IndexedDB does, so a key holding undefined survives.
function stubIndexedDb() {
  const values = new Map<string, unknown>()
  const database = {
    close() {},
    transaction() {
      const transaction = {
        oncomplete: () => {},
        objectStore: () => ({
          get(key: string) {
            const request = {
              result: structuredClone(values.get(key)),
              onsuccess: () => {},
            }
            queueMicrotask(() => {
              request.onsuccess()
              transaction.oncomplete()
            })
            return request
          },
          put(value: unknown, key: string) {
            values.set(key, structuredClone(value))
          },
        }),
      }
      return transaction
    },
  }
  vi.stubGlobal("indexedDB", {
    open() {
      const request = { result: database, onsuccess: () => {} }
      queueMicrotask(() => request.onsuccess())
      return request
    },
  })
}

const authorization = {
  state: "state",
  redirectUri: "https://app.example/callback",
  codeVerifier: "verifier",
}

describe("the default browser store", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("reads back a pending sign-in that has no session yet", async () => {
    stubIndexedDb()
    const store = createUserStateStore("environment", undefined)

    await store.update(() => ({ authorization, session: undefined }))

    await expect(store.load()).resolves.toEqual({
      authorization,
      session: undefined,
    })
  })

  it("reads back a cleared state", async () => {
    stubIndexedDb()
    const store = createUserStateStore("environment", undefined)

    await store.update(() => ({
      authorization: undefined,
      session: undefined,
    }))

    await expect(store.load()).resolves.toEqual({
      authorization: undefined,
      session: undefined,
    })
  })
})
