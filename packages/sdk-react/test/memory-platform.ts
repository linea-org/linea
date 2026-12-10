import type {
  LineaUserProofKeyStore,
  LineaUserStorage,
} from "@linealabs/sdk/user"

/** In-memory storage and proof keys for tests; the client keeps nothing without them off a browser. */
export function memoryPlatform(): {
  storage: LineaUserStorage
  proofKeys: LineaUserProofKeyStore
} {
  const webCrypto = globalThis.crypto
  const values = new Map<string, string>()
  const keys = new Map<string, CryptoKey>()
  let sequence = 0
  return {
    storage: {
      getItem(key) {
        return Promise.resolve(values.get(key) ?? null)
      },
      setItem(key, value) {
        values.set(key, value)
        return Promise.resolve()
      },
      removeItem(key) {
        values.delete(key)
        return Promise.resolve()
      },
    },
    proofKeys: {
      async create() {
        const pair = await webCrypto.subtle.generateKey(
          { name: "ECDSA", namedCurve: "P-256" },
          false,
          ["sign", "verify"]
        )
        const id = `test-key-${sequence++}`
        keys.set(id, pair.privateKey)
        return {
          id,
          publicJwk: await webCrypto.subtle.exportKey("jwk", pair.publicKey),
        }
      },
      async sign(id, data) {
        const key = keys.get(id)
        if (!key) throw new Error("Proof key is unavailable")
        return webCrypto.subtle.sign(
          { name: "ECDSA", hash: "SHA-256" },
          key,
          data
        )
      },
      remove(id) {
        keys.delete(id)
        return Promise.resolve()
      },
    },
  }
}
