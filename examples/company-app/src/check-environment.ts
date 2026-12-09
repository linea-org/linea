import { missingEnvironmentMessage } from "./environment.ts"

// Imported first by server.ts and run on its own by `start`, so a missing value is reported before the slow build.
const message = missingEnvironmentMessage(process.env)
if (message) {
  console.error(message)
  process.exit(1)
}
