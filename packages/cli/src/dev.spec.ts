import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { describe, expect, it } from "vitest"
import type { DockerOptions } from "./docker.js"
import { main } from "./main.js"
import { readState, statePath, writeState } from "./state.js"
import {
  fakeApi,
  platformClone,
  temporaryDirectory,
  testContext,
  workflow,
  WORKFLOW_ID,
} from "./test-support.js"

const SEEDED = JSON.stringify({
  apiKey: { rawKey: "lin_seeded" },
  workflow: { id: WORKFLOW_ID, slug: "hello-world" },
  workspace: { slug: "dev" },
  signIn: { email: "dev@example.com", password: "password" },
})

/** A `docker` that records its calls. `fails` names the words of the commands that exit 1. */
function fakeDocker({
  fails = [] as string[],
  running = "",
  seeds = SEEDED,
} = {}) {
  const calls: { args: string[]; options?: DockerOptions }[] = []
  const docker = (args: string[], options?: DockerOptions) => {
    calls.push({ args, options })
    const line = args.join(" ")
    if (fails.some((words) => line.includes(words))) {
      return { status: 1, stdout: "" }
    }
    // No database volume unless a test says otherwise.
    if (line.startsWith("volume inspect")) return { status: 1, stdout: "" }
    if (line.includes(" ps ")) return { status: 0, stdout: running }
    if (line.includes(" exec ")) return { status: 0, stdout: seeds }
    return { status: 0, stdout: "" }
  }
  const composed = () =>
    calls
      .filter(({ args }) => args[0] === "compose" && args[1] !== "version")
      .map(({ args }) => args.slice(5).join(" "))
  /** Whether the API and the dashboard are paused, so that neither answers. */
  const paused = () =>
    composed().findLast((line) => line.includes("pause")) === "pause api web"
  return { docker, calls, composed, paused }
}

function setup(
  options: Parameters<typeof fakeDocker>[0] = {},
  {
    answer = () => workflow(),
    otherServer = "",
    ...overrides
  }: Parameters<typeof testContext>[0] & {
    answer?: Parameters<typeof fakeApi>[0]
    /** The address of a server that is not in the stack. */
    otherServer?: string
  } = {}
) {
  const docker = fakeDocker(options)
  const api = fakeApi(answer)
  const test = testContext({
    docker: docker.docker,
    fetch: (input, init) =>
      docker.paused() && new globalThis.Request(input).url !== `${otherServer}/`
        ? Promise.reject(new DOMException("timed out", "TimeoutError"))
        : api.fetch(input, init),
    ...overrides,
  })
  return { ...test, docker, platform: platformClone() }
}

describe("linea dev", () => {
  it("builds one image at a time, starts, seeds and saves the key", async () => {
    const { context, out, docker, platform } = setup()

    expect(await main(context, ["dev", "--platform", platform])).toBe(0)

    expect(docker.composed()).toEqual([
      "unpause",
      "ps --services --status running",
      "build api",
      "build background-worker",
      "build execution-worker",
      "build web",
      "unpause",
      "ps --services --status running",
      "up --detach --wait",
      "pause api web",
      "unpause api web",
      "exec -T api node dist/scripts/dev-seed.js --json",
    ])
    const up = docker.calls.find(({ args }) => args.includes("up"))
    expect(up?.args.slice(0, 5)).toEqual([
      "compose",
      "--project-name",
      "linea-dev",
      "--file",
      `${platform}/docker/local/compose.yml`,
    ])
    const state = readState(context.home)
    expect(state?.seeded?.apiKey).toBe("lin_seeded")
    expect(up?.options?.env?.LINEA_LOCAL_ENCRYPTION_KEY).toBe(
      state?.secrets.encryptionKey
    )
    expect(out.join("\n")).toContain("linea run hello-world")
  })

  it("writes the state file readable only by the user", async () => {
    const { context, platform } = setup()

    await main(context, ["dev", "--platform", platform])

    const path = statePath(context.home)
    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(statSync(dirname(path)).mode & 0o777).toBe(0o700)
  })

  it("keeps the secrets and a key that still works", async () => {
    const { context, docker, platform } = setup()
    await main(context, ["dev", "--platform", platform])
    const first = readFileSync(statePath(context.home), "utf8")
    docker.calls.length = 0

    expect(await main(context, ["dev", "--platform", platform])).toBe(0)

    expect(readFileSync(statePath(context.home), "utf8")).toBe(first)
    expect(docker.composed()).not.toContain(
      "exec -T api node dist/scripts/dev-seed.js --json"
    )
  })

  it("seeds again when the saved key is refused", async () => {
    let refusals = 0
    const { context, docker, platform } = setup(
      {},
      {
        answer: ({ url }) =>
          url.pathname.startsWith("/v1/workflows/") && refusals-- > 0
            ? undefined
            : workflow(),
      }
    )
    await main(context, ["dev", "--platform", platform])
    docker.calls.length = 0
    refusals = 1

    expect(await main(context, ["dev", "--platform", platform])).toBe(0)

    expect(docker.composed()).toContain(
      "exec -T api node dist/scripts/dev-seed.js --json"
    )
  })

  it("says the images are not published without --platform", async () => {
    const { context, err, docker } = setup()

    expect(await main(context, ["dev"])).toBe(2)
    expect(err.join()).toContain("not published yet")
    expect(docker.calls).toEqual([])
  })

  it("refuses a folder that is not a platform clone", async () => {
    const { context, err } = setup()

    expect(
      await main(context, ["dev", "--platform", temporaryDirectory()])
    ).toBe(2)
    expect(err.join()).toContain("no docker/local/compose.yml")
  })

  it.each([
    ["compose version", "Docker with Compose v2 is required"],
    ["info", "Docker is not running"],
    ["build web", "docker compose build web failed"],
  ])("exits 2 when %s fails", async (command, message) => {
    const { context, err, platform } = setup({ fails: [command] })

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(err.join()).toContain(message)
  })

  it.each([`a warning\n${SEEDED}`, "{}", '{"apiKey":{"rawKey":"lin_x"}}'])(
    "saves no key and repeats nothing of unexpected seed output",
    async (seeds) => {
      const { context, err, platform } = setup({ seeds })

      expect(await main(context, ["dev", "--platform", platform])).toBe(2)

      expect(err.join()).toContain("seed script did not print")
      expect(err.join()).not.toContain("lin_")
      expect(readState(context.home)?.seeded).toBeUndefined()
    }
  )

  it("shows the logs when the stack does not start", async () => {
    const { context, docker, platform } = setup({
      fails: ["up --detach --wait"],
    })

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(docker.composed().slice(-2)).toEqual(["logs --tail 40", "down"])
  })

  it("names a busy port and records nothing", async () => {
    const { context, err, platform } = setup(
      {},
      { portInUse: (port) => Promise.resolve(port === 4101) }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(err.join()).toContain("Port 4101 is already in use")
    expect(existsSync(statePath(context.home))).toBe(false)
  })

  it("refuses a port that was taken during the build", async () => {
    const { context, err, docker, platform } = setup(
      {},
      {
        portInUse: () =>
          Promise.resolve(docker.composed().includes("build web")),
      }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(err.join()).toContain("Port 4100 is already in use")
    expect(docker.composed()).not.toContain("up --detach --wait")
  })

  it.each([
    "http://127.0.0.1:4100",
    "http://[::1]:4100",
    "http://127.0.0.1:4101",
    "http://[::1]:4101",
  ])(
    "refuses another server on %s and leaves nothing that blocks a retry",
    async (otherServer) => {
      const { context, err, out, docker, platform } = setup({}, { otherServer })

      expect(await main(context, ["dev", "--platform", platform])).toBe(2)

      expect(err.join()).toContain(`Another server answers on ${otherServer},`)
      expect(out).toEqual([])
      expect(docker.composed().slice(-2)).toEqual(["unpause api web", "down"])
    }
  )

  it("keeps the saved key when another server answers", async () => {
    const { context, docker, platform } = setup(
      {},
      { otherServer: "http://127.0.0.1:4100" }
    )
    saved(context.home, platform, SAVED_KEY)

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)

    expect(readState(context.home)?.seeded).toEqual(SAVED_KEY)
    expect(docker.composed().join()).not.toContain("dev-seed")
  })

  it("stops what it started when an address does not answer", async () => {
    const { context, err, docker, platform } = setup(
      {},
      { answer: () => undefined }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(err.join()).toContain("http://localhost:4100/v1/health did not")
    expect(docker.composed().at(-1)).toBe("down")
  })

  it("leaves a stack that ran before, and says how to stop it", async () => {
    const { context, err, docker, platform } = setup(
      { running: "postgres\n" },
      { otherServer: "http://127.0.0.1:4101" }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(docker.composed()).not.toContain("down")
    expect(err.join()).toContain('Run "linea dev stop"')
  })

  it("names the state file when its key is malformed", async () => {
    const { context, err, docker, platform } = setup()
    saved(context.home, platform, { ...SAVED_KEY, apiKey: "nonsense" })

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(err.join()).toContain(`${statePath(context.home)} is damaged`)
    expect(err.join()).not.toContain("nonsense")
    expect(docker.composed()).toEqual([])
  })

  it("does not count its own running services as busy ports", async () => {
    const { context, platform } = setup(
      { running: "api\nweb\n" },
      { portInUse: () => Promise.resolve(true) }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(0)
  })

  it("will not start over a database whose secrets are lost", async () => {
    const test = testContext()
    const platform = platformClone()

    expect(await main(test.context, ["dev", "--platform", platform])).toBe(2)
    expect(test.err.join()).toContain("linea dev reset --platform")
    expect(existsSync(statePath(test.context.home))).toBe(false)
  })
})

const SAVED_KEY = {
  apiKey: "lin_saved",
  workflowId: WORKFLOW_ID,
  workflowSlug: "hello-world",
  workspaceSlug: "dev",
  email: "dev@example.com",
  password: "password",
}

function saved(home: string, platform: string, seeded?: typeof SAVED_KEY) {
  writeState(home, {
    platform,
    seeded,
    secrets: {
      encryptionKey: "a",
      connectionKey: "b",
      authSecret: "c",
      dashboardSecret: "d",
    },
  })
}

describe("linea dev stop and reset", () => {
  it("stops the recorded stack and keeps the state and data", async () => {
    const { context, docker, platform } = setup()
    saved(context.home, platform)

    expect(await main(context, ["dev", "stop"])).toBe(0)

    expect(docker.composed()).toEqual(["down"])
    expect(existsSync(statePath(context.home))).toBe(true)
  })

  it("asks for --platform when nothing was recorded", async () => {
    const { context, err } = setup()

    expect(await main(context, ["dev", "stop"])).toBe(2)
    expect(err.join()).toContain("Pass --platform <path>")
  })

  it("needs --yes to delete without a terminal", async () => {
    const { context, err, docker, platform } = setup()
    saved(context.home, platform)

    expect(await main(context, ["dev", "reset"])).toBe(2)
    expect(err.join()).toContain("linea dev reset --yes")
    expect(docker.composed()).toEqual([])
  })

  it("deletes nothing when the answer is no", async () => {
    const { context, out, docker, platform } = setup(
      {},
      { confirm: () => Promise.resolve(false) }
    )
    saved(context.home, platform)

    expect(await main(context, ["dev", "reset"])).toBe(0)

    expect(out).toEqual(["Nothing was deleted."])
    expect(docker.composed()).toEqual([])
    expect(existsSync(statePath(context.home))).toBe(true)
  })

  it("deletes the volumes and the state with --yes", async () => {
    const { context, docker, platform } = setup()
    saved(context.home, platform)

    expect(await main(context, ["dev", "reset", "--yes"])).toBe(0)

    expect(docker.composed()).toEqual(["down --volumes"])
    expect(existsSync(statePath(context.home))).toBe(false)
  })

  it("keeps the state when the delete fails", async () => {
    const { context, platform } = setup({ fails: ["down --volumes"] })
    saved(context.home, platform)

    expect(await main(context, ["dev", "reset", "--yes"])).toBe(2)
    expect(existsSync(statePath(context.home))).toBe(true)
  })

  it("stops past a damaged state file when given the platform clone", async () => {
    const { context, docker, platform } = setup()
    saved(context.home, platform)
    writeFileSync(statePath(context.home), "{")

    expect(await main(context, ["dev", "stop", "--platform", platform])).toBe(0)

    expect(docker.composed()).toEqual(["down"])
    expect(readFileSync(statePath(context.home), "utf8")).toBe("{")
  })

  it("resets past a damaged state file", async () => {
    const { context, docker, platform } = setup()
    saved(context.home, platform)
    writeFileSync(statePath(context.home), "{")

    expect(await main(context, ["dev", "stop"])).toBe(2)
    expect(
      await main(context, ["dev", "reset", "--yes", "--platform", platform])
    ).toBe(0)
    expect(docker.composed()).toEqual(["down --volumes"])
  })
})
