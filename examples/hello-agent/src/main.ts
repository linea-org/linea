import { LineaEnvironment, environmentKey } from "@linealabs/sdk/server"

const required = [
  "LINEA_ENVIRONMENT_ID",
  "LINEA_ENVIRONMENT_KEY",
  "LINEA_AGENT_ID",
] as const
const missing = required.filter((name) => !process.env[name])
if (missing.length > 0) {
  console.error(`Set ${missing.join(", ")}; see examples/hello-agent/README.md`)
  process.exit(1)
}

const linea = new LineaEnvironment({
  environmentId: process.env.LINEA_ENVIRONMENT_ID!,
  environmentKey: environmentKey(process.env.LINEA_ENVIRONMENT_KEY!),
  baseUrl: process.env.LINEA_API_URL ?? "https://api.getlinea.app",
})

const subject = await linea.subjects.provision({
  issuerSubject: "hello-agent-example",
  metadata: {},
})
const started = await linea.executions.start({
  agentId: process.env.LINEA_AGENT_ID!,
  externalSubjectId: subject.id,
  input: JSON.parse(process.env.LINEA_AGENT_INPUT || '{"message":"Say hello"}'),
})
console.log(`Started Execution ${started.id}`)

const finished = await linea.executions.wait(started.id)
if (finished.status === "succeeded") {
  console.log(JSON.stringify(finished.output, null, 2))
} else {
  console.error(`Execution ${finished.status}`, finished.error ?? "")
  process.exitCode = 1
}
