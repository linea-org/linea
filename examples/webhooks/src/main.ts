import { createWebhookServer } from "./receiver.ts"

const secret = process.env.LINEA_WEBHOOK_SECRET
if (!secret) {
  console.error("Set LINEA_WEBHOOK_SECRET; see examples/webhooks/README.md")
  process.exit(1)
}
const port = Number(process.env.PORT ?? 4200)

createWebhookServer({ secret, log: console.log }).listen(
  port,
  "127.0.0.1",
  () => console.log(`Waiting for webhooks on http://localhost:${port}`)
)
