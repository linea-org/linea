import {
  spawnSync,
  type SpawnSyncOptionsWithStringEncoding,
  type StdioOptions,
} from "node:child_process"
import { CliError } from "./context.js"

export type DockerOptions = {
  env?: NodeJS.ProcessEnv
  /** `show` streams to the terminal, `capture` returns stdout, `hide` discards everything. */
  output?: "show" | "capture" | "hide"
}

export type Docker = (
  args: string[],
  options?: DockerOptions
) => { status: number; stdout: string }

const STDIO: Record<NonNullable<DockerOptions["output"]>, StdioOptions> = {
  show: "inherit",
  capture: ["ignore", "pipe", "inherit"],
  hide: "ignore",
}

export const systemDocker: Docker = (args, { env, output = "show" } = {}) => {
  const options: SpawnSyncOptionsWithStringEncoding = {
    env,
    encoding: "utf8",
    stdio: STDIO[output],
  }
  const result = spawnSync("docker", args, options) // NOSONAR: the user's own docker, from their PATH
  return { status: result.status ?? 1, stdout: result.stdout ?? "" }
}

export function assertDocker(docker: Docker): void {
  if (docker(["compose", "version"], { output: "hide" }).status !== 0) {
    throw new CliError(
      "Docker with Compose v2 is required: https://docs.docker.com/get-docker/"
    )
  }
  if (docker(["info"], { output: "hide" }).status !== 0) {
    throw new CliError("Docker is not running. Start it and try again.")
  }
}
