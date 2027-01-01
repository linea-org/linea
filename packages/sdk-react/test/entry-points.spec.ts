// @vitest-environment node
import { build } from "esbuild"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

async function inputsOf(entry: string): Promise<string[]> {
  const { metafile } = await build({
    entryPoints: [resolve(import.meta.dirname, "../src", entry)],
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "neutral",
    packages: "external",
    logLevel: "silent",
  })
  const outputs = Object.values(metafile.outputs)
  return [
    ...Object.keys(metafile.inputs),
    ...outputs.flatMap(({ imports }) => imports.map(({ path }) => path)),
  ]
}

describe("entry points", () => {
  it("keeps CopilotKit, the designed components and their styles out of the main entry", async () => {
    const inputs = await inputsOf("index.ts")
    expect(
      inputs.filter((path) => /copilotkit|zod|\/ui\/|\.css$/.test(path))
    ).toEqual([])
  })

  it("keeps CopilotKit and the styles out of the ui entry", async () => {
    const inputs = await inputsOf("ui.ts")
    expect(inputs.filter((path) => /copilotkit|zod|\.css$/.test(path))).toEqual(
      []
    )
  })
})
