import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"

const required = [
  "LINEA_ENVIRONMENT_ID",
  "LINEA_ENVIRONMENT_KEY",
  "LINEA_AGENT_ID",
  "LINEA_WORKSPACE_SLUG",
  "DEMO_END_USER_SUBJECT",
  "DEMO_ACCESS_CODE",
  "ALLOWED_REPOSITORIES",
]

// A clean checkout has none of the required values, so this is what a first run sees. A developer's shell may already export some of them.
function run(entry: string, extra: Record<string, string> = {}) {
  const env: Record<string, string> = {}
  for (const [name, value] of Object.entries(process.env))
    if (value !== undefined && !required.includes(name)) env[name] = value
  return spawnSync(process.execPath, [entry], {
    cwd: new URL("..", import.meta.url),
    env: { ...env, ...extra },
    encoding: "utf8",
    timeout: 10_000,
  })
}

for (const entry of ["src/check-environment.ts", "src/server.ts"]) {
  test(`${entry} lists every missing value and where to get it`, () => {
    const result = run(entry)
    assert.equal(result.status, 1)
    for (const name of required) assert.match(result.stderr, new RegExp(name))
    assert.match(result.stderr, /README\.md/)
    assert.doesNotMatch(result.stderr, /\n\s+at /, "no stack trace")
  })
}

test("only the values still missing are listed", () => {
  const result = run("src/check-environment.ts", {
    LINEA_ENVIRONMENT_ID: "00000000-0000-4000-8000-000000000000",
    LINEA_ENVIRONMENT_KEY: "lin_env_testtesttesttesttesttest",
  })
  assert.equal(result.status, 1)
  assert.doesNotMatch(result.stderr, /LINEA_ENVIRONMENT_KEY/)
  assert.match(result.stderr, /LINEA_AGENT_ID/)
})

test("passes quietly when everything is set", () => {
  const result = run("src/check-environment.ts", {
    LINEA_ENVIRONMENT_ID: "a",
    LINEA_ENVIRONMENT_KEY: "b",
    LINEA_AGENT_ID: "c",
    LINEA_WORKSPACE_SLUG: "d",
    DEMO_END_USER_SUBJECT: "e",
    DEMO_ACCESS_CODE: "f",
    ALLOWED_REPOSITORIES: "g/h",
  })
  assert.equal(result.status, 0)
  assert.equal(result.stderr, "")
})

test("values exported in the developer's shell do not hide missing ones", () => {
  const saved = required.map((name) => [name, process.env[name]] as const)
  for (const name of required) process.env[name] = "set-in-the-parent-shell"
  try {
    const result = run("src/check-environment.ts")
    assert.equal(result.status, 1)
    for (const name of required) assert.match(result.stderr, new RegExp(name))
  } finally {
    for (const [name, value] of saved)
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
  }
})
