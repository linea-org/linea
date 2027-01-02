import { noDurableStorage } from "./no-durable-storage.js"

type AuthorizationState = {
  state: string
  redirectUri: string
  codeVerifier: string
}

export type StoredUserSession = {
  accessToken: string
  dpopNonce: string
  expiresAt: string
  externalSubjectId: string
  proofKeyId: string
  publicJwk: JsonWebKey
}

export type StoredUserState = {
  authorization: AuthorizationState | undefined
  session: StoredUserSession | undefined
  /** The `proofKeyId` of a session that expired or was refused, so that other tabs can tell it from a sign-out. */
  endedKeyId?: string | undefined
}

/** Returns the state to save, or the same object to save nothing. */
export type StateChange = (state: StoredUserState) => StoredUserState

export interface UserStateStore {
  load(): Promise<StoredUserState>
  /** Changes what is stored now, which another tab may have written, and returns the result. */
  update(change: StateChange): Promise<StoredUserState>
}

const emptyState: StoredUserState = {
  authorization: undefined,
  session: undefined,
}

/** The async store {@link LineaUser} saves its session in. Implement it over your platform's storage. */
export interface LineaUserStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

function databaseError(error: DOMException | null): Error {
  return error ?? new Error("IndexedDB operation failed")
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null
}

function isAuthorizationState(value: unknown): value is AuthorizationState {
  return (
    isObject(value) &&
    "state" in value &&
    typeof value.state === "string" &&
    "redirectUri" in value &&
    typeof value.redirectUri === "string" &&
    "codeVerifier" in value &&
    typeof value.codeVerifier === "string"
  )
}

function isStoredUserSession(value: unknown): value is StoredUserSession {
  return (
    isObject(value) &&
    "accessToken" in value &&
    typeof value.accessToken === "string" &&
    "dpopNonce" in value &&
    typeof value.dpopNonce === "string" &&
    "expiresAt" in value &&
    typeof value.expiresAt === "string" &&
    Number.isFinite(Date.parse(value.expiresAt)) &&
    "externalSubjectId" in value &&
    typeof value.externalSubjectId === "string" &&
    "proofKeyId" in value &&
    typeof value.proofKeyId === "string" &&
    "publicJwk" in value &&
    isObject(value.publicJwk) &&
    !("d" in value.publicJwk) &&
    "x" in value.publicJwk &&
    typeof value.publicJwk.x === "string" &&
    "y" in value.publicJwk &&
    typeof value.publicJwk.y === "string"
  )
}

function parseStoredUserState(value: unknown): StoredUserState | undefined {
  if (!isObject(value)) return undefined
  // JSON storage holds null for an absent half, IndexedDB holds undefined.
  const authorization =
    ("authorization" in value ? value.authorization : null) ?? undefined
  const session = ("session" in value ? value.session : null) ?? undefined
  if (authorization !== undefined && !isAuthorizationState(authorization)) {
    return undefined
  }
  if (session !== undefined && !isStoredUserSession(session)) return undefined
  const endedKeyId =
    "endedKeyId" in value && typeof value.endedKeyId === "string"
      ? value.endedKeyId
      : undefined
  return { authorization, session, endedKeyId }
}

function readState(value: unknown): StoredUserState {
  if (value === undefined) return emptyState
  const state = parseStoredUserState(value)
  if (!state) throw new Error("Stored Linea user state is invalid")
  return state
}

// Without IndexedDB or injected storage there is nowhere to keep one user's state apart, so refuse rather than share a slot between callers.
class UnavailableUserStateStore implements UserStateStore {
  async load(): Promise<StoredUserState> {
    throw new Error(noDurableStorage)
  }

  async update(): Promise<StoredUserState> {
    throw new Error(noDurableStorage)
  }
}

class IndexedDbUserStateStore implements UserStateStore {
  constructor(private readonly key: string) {}

  load(): Promise<StoredUserState> {
    return this.run("readonly", (state) => state)
  }

  update(change: StateChange): Promise<StoredUserState> {
    return this.run("readwrite", change)
  }

  // One transaction, so no other tab can write between the read and the write.
  private async run(
    mode: IDBTransactionMode,
    change: StateChange
  ): Promise<StoredUserState> {
    const database = await this.open()
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction("state", mode)
        const store = transaction.objectStore("state")
        const request = store.get(this.key)
        let next = emptyState
        transaction.onerror = () => reject(databaseError(transaction.error))
        transaction.onabort = () => reject(databaseError(transaction.error))
        transaction.oncomplete = () => resolve(next)
        request.onsuccess = () => {
          try {
            const state = readState(request.result)
            next = change(state)
            if (next !== state) store.put(next, this.key)
          } catch (error) {
            reject(
              error instanceof Error
                ? error
                : new Error("The state was not changed", { cause: error })
            )
            transaction.abort()
          }
        }
      })
    } finally {
      database.close()
    }
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("linea-user-sdk", 2)
      request.onerror = () => reject(databaseError(request.error))
      request.onsuccess = () => resolve(request.result)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("state")) {
          request.result.createObjectStore("state")
        }
        if (!request.result.objectStoreNames.contains("proof-keys")) {
          request.result.createObjectStore("proof-keys")
        }
      }
    })
  }
}

class PlatformUserStateStore implements UserStateStore {
  constructor(
    private readonly key: string,
    private readonly storage: LineaUserStorage
  ) {}

  async load(): Promise<StoredUserState> {
    const serialized = await this.storage.getItem(this.key)
    if (serialized === null) return emptyState
    let value: unknown
    try {
      value = JSON.parse(serialized)
    } catch (error) {
      throw new Error("Stored Linea user state is invalid", { cause: error })
    }
    return readState(value)
  }

  async update(change: StateChange): Promise<StoredUserState> {
    const state = await this.load()
    const next = change(state)
    if (next !== state) await this.save(next)
    return next
  }

  private async save(state: StoredUserState): Promise<void> {
    if (!state.authorization && !state.session && !state.endedKeyId) {
      await this.storage.removeItem(this.key)
      return
    }
    await this.storage.setItem(
      this.key,
      JSON.stringify({
        authorization: state.authorization ?? null,
        session: state.session ?? null,
        endedKeyId: state.endedKeyId,
      })
    )
  }
}

export function createUserStateStore(
  key: string,
  storage: LineaUserStorage | undefined
): UserStateStore {
  if (storage)
    return new PlatformUserStateStore(`linea-user-sdk:${key}`, storage)
  return typeof indexedDB === "undefined"
    ? new UnavailableUserStateStore()
    : new IndexedDbUserStateStore(key)
}
