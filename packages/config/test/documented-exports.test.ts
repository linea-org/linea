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
  it("accepts a declaration with a comment that says something", async () => {
    const messages = await messagesFor("entry.ts")
    expect(messages.join("\n")).not.toContain("`seatLimit`")
    expect(messages.join("\n")).not.toContain("`Seat`")
    expect(messages.join("\n")).not.toContain("`describeSeat`")
  })

  it("reports an export with no comment, including through a re-export", async () => {
    const messages = await messagesFor("entry.ts")
    expect(messages).toContainEqual(
      expect.stringMatching(
        /`undocumented` is exported here without a doc comment/
      )
    )
    expect(messages).toContainEqual(
      expect.stringMatching(/`bare` is exported here without a doc comment/)
    )
  })

  it("reports a comment that is too short or only repeats the name", async () => {
    const messages = await messagesFor("entry.ts")
    expect(messages).toContainEqual(expect.stringMatching(/comment on `Short`/))
    expect(messages).toContainEqual(
      expect.stringMatching(/comment on `Restated`/)
    )
  })

  it("names where to fix each problem", async () => {
    const messages = await messagesFor("entry.ts")
    expect(messages.join("\n")).toMatch(/declarations\.ts:\d+/)
  })
})
