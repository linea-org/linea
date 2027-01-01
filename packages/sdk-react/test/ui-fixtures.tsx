import type {
  ApprovalRequest,
  Execution,
  LineaUser,
  Message,
} from "@linealabs/sdk/user"
import { fireEvent, render } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { LineaUserProvider } from "../src/index.js"
import {
  approvalRequest,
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

/** How a request can leave without an answer from the user who is looking at it. */
export function endedElsewhere(): { how: string; ended: ApprovalRequest }[] {
  const late = approvalRequest("timeout")
  if (!late.decision) throw new Error("The fixture has no decision")
  return [
    { how: "cancelled", ended: approvalRequest("cancelled") },
    { how: "answered elsewhere", ended: approvalRequest("approved") },
    {
      how: "expired",
      ended: { ...late, decision: { ...late.decision, outcome: "rejected" } },
    },
  ]
}

/** A press with a mouse or finger. `fireEvent.click` alone is one from the keyboard. */
export function press(element: Element): void {
  fireEvent.click(element, { detail: 1 })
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
  const decidedIds: string[] = []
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
          cancel: () => {
            streams.delete(own)
          },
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
        decidedIds.push(String(params["id"]))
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
    decidedIds,
    /** Changes a request without an event, as one the page missed. */
    settleUnseen: (request: ApprovalRequest) => store.set(request.id, request),
    failNextDecision: () => {
      failures += 1
    },
    streamCount: () => streams.size,
    dropStreams: () => {
      for (const stream of streams) stream.close()
      streams.clear()
    },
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
