import { writeFileSync } from "node:fs"
import { delimiter, join } from "node:path"
import { expect, it } from "vitest"
import { systemDocker } from "./docker.js"
import { temporaryDirectory } from "./test-support.js"

it("gives docker its standard input", () => {
  const bin = temporaryDirectory()
  writeFileSync(join(bin, "docker"), "#!/bin/sh\ncat\n", { mode: 0o755 })
  const env = { PATH: `${bin}${delimiter}${process.env.PATH}` }

  expect(
    systemDocker(["exec"], { env, output: "capture", input: "a secret" })
  ).toEqual({ status: 0, stdout: "a secret" })
})
