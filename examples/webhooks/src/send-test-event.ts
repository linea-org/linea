import { sendTestEvent } from "./test-event.ts"

const secret = process.env.LINEA_WEBHOOK_SECRET
if (!secret) {
  console.error("Set LINEA_WEBHOOK_SECRET to the value the server uses")
  process.exit(1)
}

const response = await sendTestEvent(
  `http://localhost:${process.env.PORT ?? 4200}`,
  secret,
  crypto.randomUUID()
)
console.log(`The server answered ${response.status}`)
if (!response.ok) process.exitCode = 1
