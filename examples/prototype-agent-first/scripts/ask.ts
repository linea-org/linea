// What your own backend would do. Start the prototype first, then: pnpm ask "Where is order 4790?"
import { createLinea } from "#proposed/server"

const linea = createLinea()
const input = process.argv[2] ?? "Where is order 4790?"

const run = await linea.agent("support").run({ input, user: "nadia" })

console.log(`${run.status}: ${run.reply ?? run.error ?? "no reply yet"}`)
for (const { tool, input, status, result } of run.steps) {
  console.log(`- ${tool} (${status})`, input, result ?? "")
}
if (run.approval) {
  console.log(
    `${run.approval.question} The ${run.approval.approver} answers at ${run.approval.url}`
  )
}
