import assert from "node:assert/strict"
import { once } from "node:events"
import type { AddressInfo } from "node:net"
import { after, describe, it } from "node:test"
import { createWebhookServer } from "./receiver.ts"
import { sendTestEvent } from "./test-event.ts"

const secret = "test-secret"
const lines: string[] = []
const server = createWebhookServer({
  secret,
  log: (line) => lines.push(line),
})
server.listen(0, "127.0.0.1")
await once(server, "listening")
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
after(() => server.close())

describe("webhook receiver", () => {
  it("handles a signed event once, however often it arrives", async () => {
    const eventId = crypto.randomUUID()

    const first = await sendTestEvent(url, secret, eventId)
    const second = await sendTestEvent(url, secret, eventId)

    assert.deepEqual([first.status, second.status], [204, 204])
    assert.equal(lines.length, 1)
    assert.match(lines[0]!, /^Execution .* succeeded$/)
  })

  it("refuses an event signed with another secret", async () => {
    const response = await sendTestEvent(url, "another", crypto.randomUUID())

    assert.equal(response.status, 400)
    assert.equal(lines.length, 1)
  })

  it("refuses a body over 1 MB and anything but a POST", async () => {
    const large = await fetch(url, {
      method: "POST",
      body: "x".repeat(1_000_001),
    })
    const get = await fetch(url)

    assert.deepEqual([large.status, get.status], [413, 405])
  })
})
