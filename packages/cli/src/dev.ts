import { randomBytes } from "node:crypto"
import { existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { CliError, type Context } from "./context.js"
import { assertDocker, type DockerOptions } from "./docker.js"
import {
  readState,
  removeState,
  writeState,
  type Seeded,
  type State,
} from "./state.js"

export const API_URL = "http://localhost:4100"
export const APP_URL = "http://localhost:4101"
// Its own project, so this data and its secrets never mix with a `pnpm local` stack's.
const PROJECT = "linea-dev"
const PORTS = [
  ["api", 4100],
  ["web", 4101],
] as const
// A server on either one would answer for "localhost".
const HOSTS = ["127.0.0.1", "::1"]
// Built one at a time: four builds at once can run a small Docker VM out of memory.
const BUILT = ["api", "background-worker", "execution-worker", "web"]

function composeFile(platform: string): string {
  const file = join(platform, "docker", "local", "compose.yml")
  if (!existsSync(file)) {
    throw new CliError(
      `There is no docker/local/compose.yml in ${platform}. --platform takes a platform clone on a recent main.`
    )
  }
  return file
}

function compose(
  context: Context,
  state: Pick<State, "platform"> & Partial<State>,
  args: string[],
  options: DockerOptions = {}
) {
  return context.docker(
    [
      "compose",
      "--project-name",
      PROJECT,
      "--file",
      composeFile(state.platform),
      ...args,
    ],
    {
      ...options,
      env: {
        ...context.env,
        LINEA_LOCAL_ENCRYPTION_KEY: state.secrets?.encryptionKey,
        LINEA_LOCAL_CONNECTION_KEY: state.secrets?.connectionKey,
        LINEA_LOCAL_AUTH_SECRET: state.secrets?.authSecret,
        LINEA_LOCAL_DASHBOARD_SECRET: state.secrets?.dashboardSecret,
      },
    }
  )
}

function composeOrFail(
  context: Context,
  state: Pick<State, "platform"> & Partial<State>,
  args: string[],
  options?: DockerOptions
): string {
  const { status, stdout } = compose(context, state, args, options)
  if (status !== 0) {
    throw new CliError(`docker compose ${args.join(" ")} failed.`)
  }
  return stdout
}

/** Returns the services of this stack that already run, which hold their ports themselves. */
async function assertPortsFree(context: Context, state: State) {
  const services = composeOrFail(
    context,
    state,
    ["ps", "--services", "--status", "running"],
    { output: "capture" }
  )
  const running = new Set(services.split("\n").filter(Boolean))
  for (const [service, port] of PORTS) {
    if (running.has(service)) continue
    for (const host of HOSTS) {
      if (await context.listening(port, host)) {
        throw new CliError(
          `Port ${port} is already in use. Stop what is listening on it ("pnpm local stop" for a stack started that way) and try again.`
        )
      }
    }
  }
  return running
}

/** Whether the server at `url` answers with `proof`, given a minute: a port can open after its container is healthy. */
async function answersWith(
  context: Context,
  url: string,
  proof: string,
  headers: Record<string, string> = {}
) {
  const signal = AbortSignal.timeout(60_000)
  for (let attempt = 0; attempt < 120 && !signal.aborted; attempt += 1) {
    try {
      const response = await context.fetch(url, { headers, signal })
      return (await response.text()).includes(proof)
    } catch {
      await context.sleep(500)
    }
  }
  return false
}

// A Docker VM can start a container without its port when the host's is taken, and another Linea then answers there.
async function assertPortsAreOurs(
  context: Context,
  state: State,
  seeded: Seeded
) {
  // The dashboard serves the files of this folder, and no other container has this name.
  const container = composeOrFail(
    context,
    state,
    [
      "exec",
      "-T",
      "web",
      "sh",
      "-c",
      "tee dist/client/linea-dev.txt < /etc/hostname",
    ],
    { output: "capture" }
  )
  const proofs = {
    api: [
      `/v1/workflows/${seeded.workflowId}`,
      `"id":"${seeded.workflowId}"`,
      { authorization: `Bearer ${seeded.apiKey}` },
    ],
    web: ["/linea-dev.txt", container.trim()],
  } as const
  context.err("Checking the ports. This can take a minute.")
  for (const host of HOSTS) {
    for (const [service, port] of PORTS) {
      // The stack publishes its ports on 127.0.0.1 only.
      if (host === "::1" && !(await context.listening(port, host))) continue
      const origin = `http://${host === "::1" ? "[::1]" : host}:${port}`
      const [path, proof, headers] = proofs[service]
      if (!(await answersWith(context, `${origin}${path}`, proof, headers))) {
        throw new CliError(
          `${origin} does not answer as the Linea just started. Stop any other server on port ${port} and try again.`
        )
      }
    }
  }
}

const KEY_STATUS = `require("node:stream/consumers").text(process.stdin)
  .then((key) => fetch("http://127.0.0.1:3000/v1/workflows/" + process.argv[1], {
    headers: { authorization: "Bearer " + key },
  }))
  .then(({ status }) => console.log(status))`

/** Asks inside the container, where no other server can answer. */
function keyStillWorks(context: Context, state: State, seeded: Seeded) {
  const { stdout } = compose(
    context,
    state,
    ["exec", "-T", "api", "node", "-e", KEY_STATUS, seeded.workflowId],
    { output: "capture", input: seeded.apiKey }
  )
  const status = stdout.trim()
  if (status === "200") return true
  if (status === "401" || status === "404") return false
  throw new CliError(
    `The API answered ${status || "nothing"} to the saved key.`
  )
}

type SeedOutput = {
  apiKey: { rawKey: string }
  workflow: { id: string; slug: string }
  workspace: { slug: string }
  signIn: { email: string; password: string }
}

// The message repeats none of the output, which holds the new key.
function readSeed(output: string): Seeded {
  try {
    const result = JSON.parse(output) as SeedOutput
    const seeded = {
      apiKey: result.apiKey.rawKey,
      workflowId: result.workflow.id,
      workflowSlug: result.workflow.slug,
      workspaceSlug: result.workspace.slug,
      email: result.signIn.email,
      password: result.signIn.password,
    }
    if (Object.values(seeded).every((value) => typeof value === "string")) {
      return seeded
    }
  } catch {
    // Not JSON, or not the expected shape: reported below.
  }
  throw new CliError(
    "The seed script did not print the JSON object expected of it, so no key was saved. Check that the platform clone is on a recent main, then run linea dev again."
  )
}

// Seeding revokes the previous seed key, so a key that still works is kept.
function seed(context: Context, state: State): Seeded {
  if (state.seeded && keyStillWorks(context, state, state.seeded)) {
    return state.seeded
  }
  const output = composeOrFail(
    context,
    state,
    ["exec", "-T", "api", "node", "dist/scripts/dev-seed.js", "--json"],
    { output: "capture" }
  )
  return readSeed(output)
}

async function start(context: Context, state: State) {
  // The build takes minutes, long enough for another program to take a port.
  const running = await assertPortsFree(context, state)
  try {
    if (compose(context, state, ["up", "--detach", "--wait"]).status !== 0) {
      compose(context, state, ["logs", "--tail", "40"])
      throw new CliError("Linea did not start. The last log lines are above.")
    }
    const seeded = seed(context, state)
    await assertPortsAreOurs(context, state, seeded)
    return seeded
  } catch (error) {
    // A container that could not get its port never gets it later, so the next start needs new ones.
    if (running.size === 0) {
      compose(context, state, ["down"])
    } else {
      context.err(
        'Parts of this Linea ran before, so it was not stopped. Run "linea dev stop" before you try again; it keeps the data.'
      )
    }
    throw error
  }
}

const newSecret = () => randomBytes(32).toString("base64")

export async function up(context: Context, platformOption?: string) {
  if (!platformOption) {
    throw new CliError(
      "The Linea images are not published yet, so linea dev builds them from a platform clone: linea dev --platform <path>"
    )
  }
  const platform = resolve(context.cwd, platformOption)
  composeFile(platform)
  assertDocker(context.docker)
  const saved = readState(context.home)
  if (
    !saved &&
    context.docker(["volume", "inspect", `${PROJECT}_postgres`], {
      output: "hide",
    }).status === 0
  ) {
    throw new CliError(
      `A database from an earlier run exists, but ~/.config/linea/dev.json is gone and its stored secrets cannot be read without it. Restore the file, or delete the data with "linea dev reset --platform ${platformOption}".`
    )
  }
  const state: State = saved
    ? { ...saved, platform }
    : {
        platform,
        secrets: {
          encryptionKey: newSecret(),
          connectionKey: newSecret(),
          authSecret: newSecret(),
          dashboardSecret: newSecret(),
        },
      }
  await assertPortsFree(context, state)
  writeState(context.home, state)

  for (const service of BUILT) composeOrFail(context, state, ["build", service])
  const seeded = await start(context, state)
  writeState(context.home, { ...state, seeded })

  context.out(`
Linea is running.
  Dashboard  ${APP_URL}   ${seeded.email} / ${seeded.password}
  API        ${API_URL}
  API key    ${seeded.apiKey}   (saved for "linea run")
  Next       linea run ${seeded.workflowSlug}
Stop, keeping the data: linea dev stop. Delete everything: linea dev reset.`)
}

function platformFor(
  context: Context,
  state: State | undefined,
  platformOption: string | undefined
): string {
  const platform = platformOption
    ? resolve(context.cwd, platformOption)
    : state?.platform
  if (!platform) {
    throw new CliError(
      "linea dev has not recorded a platform clone here. Pass --platform <path>."
    )
  }
  return platform
}

/** A damaged state file does not stop a command that was told where the platform clone is. */
function stateFor(
  context: Context,
  platformOption: string | undefined
): State | undefined {
  try {
    return readState(context.home)
  } catch (error) {
    if (platformOption && error instanceof CliError) return undefined
    throw error
  }
}

export function stop(context: Context, platformOption?: string) {
  const state = stateFor(context, platformOption)
  const platform = platformFor(context, state, platformOption)
  assertDocker(context.docker)
  composeOrFail(context, { ...state, platform }, ["down"])
}

export async function reset(
  context: Context,
  { platform: platformOption, yes }: { platform?: string; yes?: boolean }
) {
  const state = stateFor(context, platformOption)
  const platform = platformFor(context, state, platformOption)
  composeFile(platform)
  assertDocker(context.docker)
  if (!yes) {
    if (!context.confirm) {
      throw new CliError(
        'This deletes all data of the local Linea. Confirm with "linea dev reset --yes".'
      )
    }
    if (!(await context.confirm("Delete all data of the local Linea?"))) {
      context.out("Nothing was deleted.")
      return
    }
  }
  composeOrFail(context, { ...state, platform }, ["down", "--volumes"])
  removeState(context.home)
}
