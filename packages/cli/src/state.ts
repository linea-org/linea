import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { CliError } from "./context.js"

export type Secrets = {
  encryptionKey: string
  connectionKey: string
  authSecret: string
  dashboardSecret: string
}

export type Seeded = {
  apiKey: string
  workflowId: string
  workflowSlug: string
  workspaceSlug: string
  email: string
  password: string
}

export type State = {
  platform: string
  secrets: Secrets
  seeded?: Seeded
}

export const statePath = (home: string): string =>
  join(home, ".config", "linea", "dev.json")

const hasStrings = (value: unknown, names: string[]): boolean =>
  typeof value === "object" &&
  value !== null &&
  names.every(
    (name) => typeof (value as Record<string, unknown>)[name] === "string"
  )

function isState(value: unknown): value is State {
  if (!hasStrings(value, ["platform"])) return false
  const { secrets, seeded } = value as Record<string, unknown>
  return (
    hasStrings(secrets, [
      "encryptionKey",
      "connectionKey",
      "authSecret",
      "dashboardSecret",
    ]) &&
    (seeded === undefined ||
      hasStrings(seeded, [
        "apiKey",
        "workflowId",
        "workflowSlug",
        "workspaceSlug",
        "email",
        "password",
      ]))
  )
}

export function readState(home: string): State | undefined {
  const path = statePath(home)
  let text: string
  try {
    text = readFileSync(path, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
    throw error
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = undefined
  }
  if (isState(parsed)) {
    const { seeded } = parsed
    // A damaged key can be replaced, unlike the secrets.
    return seeded && !/^lin_[\w-]+$/.test(seeded.apiKey)
      ? { ...parsed, seeded: undefined }
      : parsed
  }
  throw new CliError(
    `${path} is damaged. Restore it, stop the stack with "linea dev stop --platform <path>", or delete the local data with "linea dev reset --platform <path>".`
  )
}

/** Written to a new file and renamed, so it is never readable by others or half written. */
export function writeState(home: string, state: State): void {
  const path = statePath(home)
  const next = `${path}.tmp`
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  rmSync(next, { force: true })
  writeFileSync(next, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
  renameSync(next, path)
}

export function removeState(home: string): void {
  rmSync(statePath(home), { force: true })
}
