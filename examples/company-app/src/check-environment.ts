import { missingEnvironmentMessage } from "./environment.ts"

// Imported first by server.ts and run alone by `start`, to report a missing
// value before the slow build.
const message = missingEnvironmentMessage(process.env)
if (message) {
  console.error(message)
  process.exit(1)
}
