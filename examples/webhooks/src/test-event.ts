import { signTestWebhook } from "@linealabs/sdk/webhooks"

export function sendTestEvent(url: string, secret: string, eventId: string) {
  const { headers, body } = signTestWebhook({
    secret,
    event: {
      id: eventId,
      type: "execution.completed",
      version: 1,
      createdAt: new Date().toISOString(),
      environmentId: crypto.randomUUID(),
      data: { executionId: crypto.randomUUID(), status: "succeeded" },
    },
  })
  return fetch(url, { method: "POST", headers, body })
}
