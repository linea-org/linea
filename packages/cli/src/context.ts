import type { Docker } from "./docker.js"

/** Everything a command takes from the machine, so tests can stand in for it. */
export type Context = {
  env: NodeJS.ProcessEnv
  home: string
  cwd: string
  fetch: typeof fetch
  docker: Docker
  listening: (port: number, host: string) => Promise<boolean>
  /** Undefined without a terminal to ask on. */
  confirm: ((question: string) => Promise<boolean>) | undefined
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>
  /** Aborts on Ctrl-C from the moment it is called. */
  interrupt: () => AbortSignal
  out: (line: string) => void
  err: (line: string) => void
}

/** A mistake or a missing API: printed without a stack, exit code 2. */
export class CliError extends Error {}
