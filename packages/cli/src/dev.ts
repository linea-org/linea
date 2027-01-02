import { randomBytes } from "node:crypto"
import { existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { Linea, LineaApiError } from "@linealabs/sdk"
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
  // A start interrupted in assertPortsAreOurs leaves containers that Docker refuses to start.
  compose(context, state, ["unpause"], { output: "hide" })
  const services = composeOrFail(
    context,
    state,
    ["ps", "--services", "--status", "running"],
    { output: "capture" }
  )
  const running = new Set(services.split("\n").filter(Boolean))
  for (const [service, port] of PORTS) {
    if (!running.has(service) && (await context.portInUse(port))) {
      throw new CliError(
        `Port ${port} is already in use. Stop what is listening on it ("pnpm local stop" for a stack started that way) and try again.`
      )
    }
  }
  return running
}

async function answers(context: Context, url: string) {
  try {
    await context.fetch(url, { signal: AbortSignal.timeout(1000) })
    return true
  } catch {
    return false
  }
}

// A Docker VM can start a container without its port when the host's is taken, and another Linea then answers there.
async function assertPortsAreOurs(context: Context, state: State) {
  const services = PORTS.map(([service]) => service)
  const urls = PORTS.flatMap(([, port]) => [
    `http://127.0.0.1:${port}`,
    `http://[::1]:${port}`,
  ])
  // Paused, our own containers can't answer.
  composeOrFail(context, state, ["pause", ...services])
  const answered = await Promise.all(urls.map((url) => answers(context, url)))
  composeOrFail(context, state, ["unpause", ...services])
  const taken = urls.filter((_, index) => answered[index])
  if (taken.length > 0) {
    throw new CliError(
      `Another server answers on ${taken.join(" and ")}, not the Linea just started. Stop it and try again.`
    )
  }
}

// Docker can report a container healthy a moment before its published port answers on the host.
async function waitFor(context: Context, url: string) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const response = await context.fetch(url).catch(() => undefined)
    if (response?.ok) return
    await context.sleep(500)
  }
  throw new CliError(`${url} did not answer.`)
}

async function keyStillWorks(context: Context, seeded: Seeded) {
  const linea = new Linea({
    apiKey: seeded.apiKey,
    baseUrl: API_URL,
    fetch: context.fetch,
  })
  try {
    await linea.workflows.get(seeded.workflowId)
    return true
  } catch (error) {
    if (
      error instanceof LineaApiError &&
      (error.status === 401 || error.status === 404)
    ) {
      return false
    }
    throw error
  }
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
async function seed(context: Context, state: State): Promise<Seeded> {
  if (state.seeded && (await keyStillWorks(context, state.seeded))) {
    return state.seeded
  }
  const output = composeOrFail(
    context,
    state,
    ["exec", "-T", "api", "node", "dist/scripts/dev-seed.js", "--json"],
    { output: "capture" }
  )
  const seeded = readSeed(output)
  writeState(context.home, { ...state, seeded })
  return seeded
}

async function start(context: Context, state: State) {
  // The build takes minutes, long enough for another program to take a port.
  const running = await assertPortsFree(context, state)
  try {
    if (compose(context, state, ["up", "--detach", "--wait"]).status !== 0) {
      compose(context, state, ["logs", "--tail", "40"])
      throw new CliError("Linea did not start. The last log lines are above.")
    }
    await assertPortsAreOurs(context, state)
    await waitFor(context, `${API_URL}/v1/health`)
    await waitFor(context, `${APP_URL}/healthz`)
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
  await start(context, state)
  const seeded = await seed(context, state)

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
