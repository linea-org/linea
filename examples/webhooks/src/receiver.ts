import { createServer, type IncomingMessage, type Server } from "node:http"
import {
  routeWebhookEvent,
  verifyWebhookRequest,
  type WebhookHandlers,
} from "@linealabs/sdk/webhooks"

const maximumBodyBytes = 1_000_000

async function readBody(request: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size <= maximumBodyBytes) chunks.push(chunk)
  }
  return size > maximumBodyBytes ? null : Buffer.concat(chunks)
}

function handlers(log: (line: string) => void): WebhookHandlers {
  return {
    "approval_request.created": ({ data }) => {
      const link = data.reviewUrl ? `: ${data.reviewUrl}` : ""
      log(`Approval ${data.approvalRequestId} is waiting${link}`)
    },
    "approval_request.decided": ({ data }) =>
      log(`Approval ${data.approvalRequestId} was ${data.outcome}`),
    "execution.completed": ({ data }) =>
      log(`Execution ${data.executionId} succeeded`),
    "execution.failed": ({ data }) =>
      log(`Execution ${data.executionId} failed`),
  }
}

export function createWebhookServer({
  secret,
  log,
}: {
  secret: string
  log: (line: string) => void
}): Server {
  // Use your database here: this forgets every event when the process stops.
  const handled = new Set<string>()

  async function receive(request: IncomingMessage): Promise<number> {
    if (request.method !== "POST") return 405
    const body = await readBody(request)
    if (!body) return 413
    const webhook = await verifyWebhookRequest(
      { headers: request.headers, body },
      { secret }
    )
    if (!webhook.valid) return 400
    const { envelope } = webhook
    if (!envelope || handled.has(envelope.id)) return 204
    await routeWebhookEvent(envelope, handlers(log))
    handled.add(envelope.id)
    return 204
  }

  return createServer((request, response) => {
    void receive(request)
      .catch((error: unknown) => {
        console.error(error)
        return 500
      })
      .then((status) => response.writeHead(status).end())
  })
}
