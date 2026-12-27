import { spawnSync } from "node:child_process"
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

export const systemDocker: Docker = (args, { env, output = "show" } = {}) => {
  const result = spawnSync("docker", args, {
    env,
    encoding: "utf8",
    stdio:
      output === "show"
        ? "inherit"
        : output === "hide"
          ? "ignore"
          : ["ignore", "pipe", "inherit"],
  })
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
