// Runs after tsup, which deletes declarations it did not write and has no step for these.
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const dist = join(root, "dist")

copyFileSync(join(root, "src/ui/styles.css"), join(dist, "styles.css"))
// TypeScript refuses a side-effect import that has no declarations. CommonJS ones load from both kinds of module.
writeFileSync(join(dist, "styles.css.d.cts"), "export {}\n")

// With shared chunks, tsup starts CommonJS files with its own code, and "use client" only counts as the first statement.
// Moving it to the front moves nothing after it, so the source maps stay right.
const directive = '"use client";'
for (const file of readdirSync(dist).filter((name) => name.endsWith(".cjs"))) {
  const path = join(dist, file)
  const source = readFileSync(path, "utf8")
  const start = source.indexOf(directive)
  if (start === -1 || source.slice(0, start).includes("\n")) {
    throw new Error(`${file} has no ${directive} on its first line`)
  }
  const rest = source.slice(start + directive.length)
  writeFileSync(path, directive + source.slice(0, start) + rest)
}
