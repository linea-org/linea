import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { DockerOptions } from "./docker.js"
import { main } from "./main.js"
import { readState, statePath, writeState } from "./state.js"
import {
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
  keyStatus = "200",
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
    if (line.includes("dev-seed")) return { status: 0, stdout: seeds }
    if (line.includes(" exec -T web ")) return { status: 0, stdout: "web-1\n" }
    if (line.includes(" exec -T api ")) return { status: 0, stdout: keyStatus }
    return { status: 0, stdout: "" }
  }
  const composed = () =>
    calls
      .filter(({ args }) => args[0] === "compose" && args[1] !== "version")
      .map(({ args }) => args.slice(5).join(" "))
  return { docker, calls, composed }
}

type Server = (signal: AbortSignal) => Promise<Response>

const refused = () => Promise.reject(new TypeError("fetch failed"))

/** `servers` stand in for the stack's own at their address, such as "127.0.0.1:4100". */
function setup(
  options: Parameters<typeof fakeDocker>[0] = {},
  {
    servers = {},
    ...overrides
  }: Parameters<typeof testContext>[0] & {
    servers?: Record<string, Server>
  } = {}
) {
  const docker = fakeDocker(options)
  const started = () => docker.composed().includes("up --detach --wait")
  const own: Record<string, Server> = {
    "127.0.0.1:4100": () => Promise.resolve(Response.json(workflow())),
    "127.0.0.1:4101": () => Promise.resolve(new Response("web-1\n")),
  }
  const test = testContext({
    docker: docker.docker,
    listening: (port, host) =>
      Promise.resolve(started() && `[${host}]:${port}` in servers),
    fetch: (input, init) => {
      const { host, signal } = requestOf(input, init)
      return ({ ...own, ...servers }[host] ?? refused)(signal)
    },
    ...overrides,
  })
  return { ...test, docker, platform: platformClone() }
}

function requestOf(...[input, init]: Parameters<typeof fetch>) {
  const { url, signal } = new Request(input, init)
  return { host: new URL(url).host, signal }
}

afterEach(() => vi.restoreAllMocks())

describe("linea dev", () => {
  it("builds one image at a time, starts, seeds and saves the key", async () => {
    const { context, out, docker, platform } = setup()

    expect(await main(context, ["dev", "--platform", platform])).toBe(0)

    expect(docker.composed()).toEqual([
      "ps --services --status running",
      "build api",
      "build background-worker",
      "build execution-worker",
      "build web",
      "ps --services --status running",
      "up --detach --wait",
      "exec -T api node dist/scripts/dev-seed.js --json",
      "exec -T web sh -c tee dist/client/linea-dev.txt < /etc/hostname",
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

  it.each(["401", "404"])(
    "seeds again when the API answers %s to the saved key",
    async (keyStatus) => {
      const { context, platform } = setup({ keyStatus })
      saved(context.home, platform, SAVED_KEY)

      expect(await main(context, ["dev", "--platform", platform])).toBe(0)

      expect(readState(context.home)?.seeded?.apiKey).toBe("lin_seeded")
    }
  )

  it.each([
    [{ keyStatus: "500" }, "answered 500 to"],
    [{ fails: ["node -e"] }, "answered nothing to"],
  ])(
    "keeps the saved key when the API can't tell whether it works",
    async (options, message) => {
      const { context, err, docker, platform } = setup(options)
      saved(context.home, platform, SAVED_KEY)

      expect(await main(context, ["dev", "--platform", platform])).toBe(2)

      expect(err.join()).toContain(message)
      expect(err.join()).not.toContain(SAVED_KEY.apiKey)
      expect(docker.composed().join()).not.toContain("dev-seed")
      expect(readState(context.home)?.seeded).toEqual(SAVED_KEY)
    }
  )

  it("passes the saved key on standard input, never in an argument", async () => {
    const { context, docker, platform } = setup()
    saved(context.home, platform, SAVED_KEY)

    expect(await main(context, ["dev", "--platform", platform])).toBe(0)

    const inputs = docker.calls.map(({ options }) => options?.input)
    expect(inputs).toContain(SAVED_KEY.apiKey)
    const args = docker.calls.flatMap((call) => call.args)
    expect(args.join(" ")).not.toContain(SAVED_KEY.apiKey)
  })

  it("replaces a malformed saved key", async () => {
    const { context, docker, platform } = setup()
    saved(context.home, platform, { ...SAVED_KEY, apiKey: "lin_s\u00e4ved" })

    expect(await main(context, ["dev", "--platform", platform])).toBe(0)

    expect(readState(context.home)?.seeded?.apiKey).toBe("lin_seeded")
    expect(JSON.stringify(docker.calls)).not.toContain("lin_s\u00e4ved")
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
      { listening: (port) => Promise.resolve(port === 4101) }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(err.join()).toContain("Port 4101 is already in use")
    expect(existsSync(statePath(context.home))).toBe(false)
  })

  it("refuses a port that was taken during the build", async () => {
    const { context, err, docker, platform } = setup(
      {},
      {
        listening: () =>
          Promise.resolve(docker.composed().includes("build web")),
      }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(err.join()).toContain("Port 4100 is already in use")
    expect(docker.composed()).not.toContain("up --detach --wait")
  })

  const page = () => Promise.resolve(new Response("<html>A page</html>"))
  const otherServers: Record<string, () => Server> = {
    "answers 200 to everything": () => page,
    "knows no key and no file": () => () =>
      Promise.resolve(Response.json({ message: "No" }, { status: 401 })),
    "answers only after a while": () => {
      let calls = 0
      return () => (++calls > 24 ? page() : refused())
    },
    "never answers": () => (signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("timed out")))
      }),
  }
  const addresses = [
    "127.0.0.1:4100",
    "[::1]:4100",
    "127.0.0.1:4101",
    "[::1]:4101",
  ]

  it.each(
    addresses.flatMap((address) =>
      Object.keys(otherServers).map((kind) => ({ address, kind }))
    )
  )(
    "refuses a server on $address that $kind, and keeps the saved key",
    async ({ address, kind }) => {
      const expired = new AbortController()
      vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
        setTimeout(() => expired.abort(), 20)
        return expired.signal
      })
      const { context, err, out, docker, platform } = setup(
        {},
        { servers: { [address]: otherServers[kind]() } }
      )
      saved(context.home, platform, SAVED_KEY)

      expect(await main(context, ["dev", "--platform", platform])).toBe(2)

      expect(err[0]).toContain("Checking the ports")
      expect(err.join()).toContain(`http://${address} does not answer as the`)
      expect(out).toEqual([])
      expect(docker.composed().at(-1)).toBe("down")
      expect(docker.composed().join()).not.toContain("dev-seed")
      expect(readState(context.home)?.seeded).toEqual(SAVED_KEY)
    }
  )

  it("saves no new key that another server refuses", async () => {
    const { context, platform } = setup(
      {},
      { servers: { "127.0.0.1:4100": page } }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(readState(context.home)?.seeded).toBeUndefined()
  })

  it("waits for a port that opens after its container is healthy", async () => {
    let calls = 0
    const { context, platform } = setup(
      {},
      {
        servers: {
          "127.0.0.1:4101": () =>
            ++calls > 5 ? Promise.resolve(new Response("web-1\n")) : refused(),
        },
      }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(0)
  })

  it("leaves a stack that ran before, and says how to stop it", async () => {
    const { context, err, docker, platform } = setup(
      { running: "postgres\n" },
      { servers: { "127.0.0.1:4101": page } }
    )

    expect(await main(context, ["dev", "--platform", platform])).toBe(2)
    expect(docker.composed()).not.toContain("down")
    expect(err.join()).toContain('Run "linea dev stop"')
  })

  it("does not count its own running services as busy ports", async () => {
    const { context, platform } = setup(
      { running: "api\nweb\n" },
      {
        listening: (_port, host) => Promise.resolve(host === "127.0.0.1"),
      }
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
