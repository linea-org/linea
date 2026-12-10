import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { ESLint } from "eslint"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"
import { documentedPublicExports } from "../src/documented-exports"

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures")

async function messagesFor(file: string): Promise<string[]> {
  const eslint = new ESLint({
    cwd: fixtures,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.ts"],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: {
            projectService: true,
            tsconfigRootDir: fixtures,
          },
        },
        plugins: {
          linea: {
            rules: { "documented-public-exports": documentedPublicExports },
          },
        },
        rules: { "linea/documented-public-exports": "error" },
      },
    ],
  })
  const [result] = await eslint.lintFiles([file])
  return (result?.messages ?? []).map((message) => message.message)
}

describe("linea/documented-public-exports", () => {
  it("accepts a comment that says something, however it is exported", async () => {
    const text = (await messagesFor("entry.ts")).join("\n")
    for (const name of [
      "seatLimit", // re-exported by name
      "Seat", // re-exported with export *
      "describeSeat", // re-exported with export *
      "teamLimit", // declared in the entry point itself
    ]) {
      expect(text).not.toContain(`\`${name}\``)
    }
  })

  it("reports a missing comment on every kind of export", async () => {
    const messages = await messagesFor("entry.ts")
    for (const name of ["undocumented", "bare", "directlyUndocumented"]) {
      expect(messages).toContainEqual(
        expect.stringContaining(`\`${name}\` is exported here without a doc`)
      )
    }
  })

  it("reports a comment that is too short or only repeats the name", async () => {
    const messages = await messagesFor("entry.ts")
    expect(messages).toContainEqual(expect.stringMatching(/comment on `Short`/))
    expect(messages).toContainEqual(
      expect.stringMatching(/comment on `Restated`/)
    )
  })

  it("reports a comment that opens with a banned phrase or its own name", async () => {
    const messages = await messagesFor("entry.ts")
    for (const name of ["seatSchema", "seatCount"]) {
      expect(messages).toContainEqual(
        expect.stringMatching(
          new RegExp(`comment on \`${name}\`.*restates the declaration`)
        )
      )
    }
  })

  it("skips declarations that live in node_modules", async () => {
    const text = (await messagesFor("entry.ts")).join("\n")
    expect(text).not.toContain("`Linter`")
    expect(text).not.toContain("`Rule`")
  })

  it("names where to fix each problem", async () => {
    const messages = await messagesFor("entry.ts")
    expect(messages.join("\n")).toMatch(/declarations\.ts:\d+/)
  })
})
