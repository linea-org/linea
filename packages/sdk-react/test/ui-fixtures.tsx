import type {
  ApprovalRequest,
  Execution,
  LineaUser,
  Message,
} from "@linealabs/sdk/user"
import { render } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { LineaUserProvider } from "../src/index.js"
import {
  approvalRequest,
  approvalRequestId,
  conversation,
  conversationId,
  executionId,
} from "./fixtures.js"
import { apiBaseUrl, environmentId, server } from "./server.js"

const api = `${apiBaseUrl}/v1/user`

export function renderWithLinea(client: LineaUser, children: ReactNode) {
  return render(
    <LineaUserProvider client={client}>{children}</LineaUserProvider>
  )
}

export function anotherRequest(title: string, id: string): ApprovalRequest {
  const request = approvalRequest("pending")
  return { ...request, id, display: { title } }
}

/** A small API: lists waiting requests, records decisions and announces them on the event stream. */
export function serveApi({
  requests = [approvalRequest("pending")],
  messages = [] as Message[],
  execution = undefined as Execution | undefined,
} = {}) {
  const encoder = new TextEncoder()
  const store = new Map(requests.map((request) => [request.id, request]))
  const streams = new Set<ReadableStreamDefaultController<Uint8Array>>()
  const decisions: unknown[] = []
  let failures = 0
  const state = { messages, execution }

  function announce(type: string, id: string) {
    const event = {
      id: crypto.randomUUID(),
      type,
      version: 1,
      createdAt: "2026-09-18T12:02:00.000Z",
      environmentId,
      data: { approvalRequestId: id, executionId, conversationId },
    }
    for (const stream of streams) {
      stream.enqueue(
        encoder.encode(`id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`)
      )
    }
  }
  function change(next: ApprovalRequest, type: string) {
    store.set(next.id, next)
    announce(type, next.id)
  }

  server.use(
    http.get(`${api}/events`, () => {
      let own: ReadableStreamDefaultController<Uint8Array>
      return new HttpResponse(
        new ReadableStream<Uint8Array>({
          start(controller) {
            own = controller
            streams.add(controller)
            controller.enqueue(encoder.encode(": connected\n\n"))
          },
          cancel: () => void streams.delete(own),
        }),
        { headers: { "content-type": "text/event-stream" } }
      )
    }),
    http.get(`${api}/approval-requests`, () =>
      HttpResponse.json({
        data: [...store.values()].filter(({ status }) => status === "pending"),
        nextCursor: null,
      })
    ),
    http.get(`${api}/approval-requests/:id`, ({ params }) =>
      HttpResponse.json(store.get(String(params["id"])))
    ),
    http.post(
      `${api}/approval-requests/:id/decisions`,
      async ({ params, request }) => {
        const body = (await request.json()) as { decision: string }
        decisions.push(body)
        if (failures > 0) {
          failures -= 1
          return HttpResponse.json(
            { error: { code: "internal_error", message: "Broken" } },
            { status: 500 }
          )
        }
        const id = String(params["id"])
        const waiting = store.get(id)
        const decided = approvalRequest(
          body.decision === "approved" ? "approved" : "rejected"
        )
        if (!waiting || !decided.decision) throw new Error("No such request")
        change(
          {
            ...waiting,
            status: "decided",
            version: 2,
            decision: decided.decision,
          },
          "approval_request.decided"
        )
        return HttpResponse.json(decided.decision, { status: 201 })
      }
    ),
    http.get(`${api}/conversations/${conversationId}`, () =>
      HttpResponse.json(conversation)
    ),
    http.get(`${api}/conversations/${conversationId}/messages`, () =>
      HttpResponse.json({ data: state.messages, nextCursor: null })
    ),
    http.get(`${api}/executions/${executionId}`, () =>
      HttpResponse.json(state.execution)
    )
  )

  return {
    state,
    decisions,
    failNextDecision: () => void (failures += 1),
    add: (request: ApprovalRequest) =>
      change(request, "approval_request.created"),
    settle: (request: ApprovalRequest) =>
      change(
        request,
        request.status === "cancelled"
          ? "approval_request.cancelled"
          : "approval_request.decided"
      ),
  }
}

export { approvalRequestId }
