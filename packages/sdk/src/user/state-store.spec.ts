import { afterEach, describe, expect, it, vi } from "vitest"

import { createUserStateStore } from "./state-store.js"

// Keeps a structured clone of each value, as IndexedDB does, so a key holding undefined survives.
// Transactions run one after another, as those that write do.
function stubIndexedDb() {
  const values = new Map<string, unknown>()
  let connections = 0
  let lastTransaction = Promise.resolve()
  const database = {
    close() {
      connections -= 1
    },
    transaction() {
      const before = lastTransaction
      let end = () => {}
      lastTransaction = new Promise((resolve) => {
        end = resolve
      })
      const transaction = {
        error: null,
        oncomplete: () => {},
        onabort: () => {},
        abort() {
          transaction.oncomplete = transaction.onabort
        },
        objectStore: () => ({
          get(key: string) {
            const request = { result: undefined as unknown, onsuccess() {} }
            void before.then(() => {
              request.result = structuredClone(values.get(key))
              request.onsuccess()
              transaction.oncomplete()
              end()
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
      queueMicrotask(() => {
        connections += 1
        request.onsuccess()
      })
      return request
    },
  })
  return { openConnections: () => connections }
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

  it("keeps what two tabs write at the same moment", async () => {
    stubIndexedDb()
    const [first, second] = [1, 2].map(() =>
      createUserStateStore("environment", undefined)
    )
    await Promise.all([
      first?.update((state) => ({ ...state, authorization })),
      second?.update((state) => ({ ...state, endedKeyId: "key" })),
    ])
    await expect(first?.load()).resolves.toMatchObject({
      authorization,
      endedKeyId: "key",
    })
  })

  // An open one would block a later version of the database in every tab.
  it("closes its connection, also after a failure", async () => {
    const { openConnections } = stubIndexedDb()
    const store = createUserStateStore("environment", undefined)
    await store.load()
    const fails = () => {
      throw new Error("Not changed")
    }
    await expect(store.update(fails)).rejects.toThrow("Not changed")
    expect(openConnections()).toBe(0)
  })
})
