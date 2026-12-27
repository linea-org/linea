import { parseArgs } from "node:util"
import { CliError, type Context } from "./context.js"
import { reset, stop, up } from "./dev.js"
import { run } from "./run.js"

const USAGE = `Usage:
  linea run <workflow slug or id> [--input <json>] [--json]
  linea dev --platform <path to a platform clone>
  linea dev stop [--platform <path>]
  linea dev reset [--yes] [--platform <path>]`

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        input: { type: "string" },
        json: { type: "boolean" },
        platform: { type: "string" },
        yes: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    })
  } catch (error) {
    throw new CliError(`${(error as Error).message}\n\n${USAGE}`)
  }
}

async function command(context: Context, args: string[]): Promise<number> {
  const { values, positionals } = parse(args)
  if (values.help) {
    context.out(USAGE)
    return 0
  }
  const [name, argument, ...extra] = positionals
  const takes = (...options: string[]) => {
    const unknown = Object.keys(values).some((key) => !options.includes(key))
    if (unknown || extra.length > 0) throw new CliError(USAGE)
  }

  if (name === "run" && argument) {
    takes("input", "json")
    return run(context, argument, values)
  }
  if (name === "dev" && argument === undefined) {
    takes("platform")
    await up(context, values.platform)
    return 0
  }
  if (name === "dev" && argument === "stop") {
    takes("platform")
    stop(context, values.platform)
    return 0
  }
  if (name === "dev" && argument === "reset") {
    takes("platform", "yes")
    await reset(context, values)
    return 0
  }
  throw new CliError(USAGE)
}

/** Runs one command and returns its exit code. */
export async function main(context: Context, args: string[]): Promise<number> {
  try {
    return await command(context, args)
  } catch (error) {
    context.err(error instanceof Error ? error.message : String(error))
    return 2
  }
}
