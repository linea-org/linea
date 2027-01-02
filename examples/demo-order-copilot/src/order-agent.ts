import {
  AbstractAgent,
  EventType,
  type BaseEvent,
  type Message,
  type RunAgentInput,
} from "@copilotkit/react-core/v2"
import { LINEA_APPROVAL_ACTION_NAME } from "@linealabs/sdk-react/copilotkit"
import { wait } from "linea-demo-kit"
import { map, Observable } from "rxjs"
import { orders } from "./demo-data"
import type { Refund, RefundDesk } from "./refunds"

type Desk = {
  refunds: RefundDesk
  onRefund: (refund: Refund) => void
  onFailure: (orderNumber: string, error: unknown) => void
}

async function* streamText(text: string): AsyncGenerator<BaseEvent> {
  const messageId = crypto.randomUUID()
  yield {
    type: EventType.TEXT_MESSAGE_START,
    messageId,
    role: "assistant",
  } as BaseEvent
  for (const delta of text.match(/\S+\s*/g) ?? []) {
    await wait(45)
    yield {
      type: EventType.TEXT_MESSAGE_CONTENT,
      messageId,
      delta,
    } as BaseEvent
  }
  yield { type: EventType.TEXT_MESSAGE_END, messageId } as BaseEvent
}

async function* callTool(
  toolCallName: string,
  input: object,
  result?: object
): AsyncGenerator<BaseEvent> {
  const toolCallId = crypto.randomUUID()
  yield {
    type: EventType.TOOL_CALL_START,
    toolCallId,
    toolCallName,
  } as BaseEvent
  yield {
    type: EventType.TOOL_CALL_ARGS,
    toolCallId,
    delta: JSON.stringify(input),
  } as BaseEvent
  yield { type: EventType.TOOL_CALL_END, toolCallId } as BaseEvent
  if (!result) return
  await wait(900)
  yield {
    type: EventType.TOOL_CALL_RESULT,
    messageId: crypto.randomUUID(),
    toolCallId,
    content: JSON.stringify(result),
    role: "tool",
  } as BaseEvent
}

async function* answer(
  message: Message,
  { refunds, onRefund, onFailure }: Desk
): AsyncGenerator<BaseEvent> {
  const text = typeof message.content === "string" ? message.content : ""
  await wait(500)
  const number = /\b\d{4}\b/.exec(text)?.[0]
  const order = orders.find((candidate) => candidate.number === number)
  const pounds = Number(/£(\d+(?:\.\d{1,2})?)/.exec(text)?.[1])
  if (order && pounds) {
    let refund: Refund
    try {
      refund = await refunds.start(order, pounds)
    } catch (error) {
      onFailure(order.number, error)
      yield* streamText("I could not ask for this refund. Please try again.")
      return
    }
    yield* streamText(refunds.notice)
    onRefund(refund)
    if (refund.approvalRequestId) {
      // The Linea adapter draws the Approval Request named in this tool call.
      yield* callTool(LINEA_APPROVAL_ACTION_NAME, {
        approvalRequestId: refund.approvalRequestId,
      })
    }
    return
  }
  if (number) {
    yield* callTool(
      "show_order",
      { number },
      order ?? { error: "order_not_found" }
    )
    yield* streamText(
      order ? "Choose what to refund." : "I have orders 4821 and 4790."
    )
    return
  }
  yield* streamText("Which order is it? I have 4821 and 4790.")
}

/** Stands in for your Copilot backend, with no model: fixed answers, streamed word by word. */
export class OrderAgent extends AbstractAgent {
  constructor(private readonly desk: Desk) {
    super()
  }

  // CopilotKit clones the agent for each thread, and the base class does not know about the desk.
  override clone(): OrderAgent {
    const copy = super.clone() as OrderAgent
    Object.assign(copy, { desk: this.desk })
    return copy
  }

  // AG-UI grows a streamed message in place, and CopilotKit only redraws a message that is a new object.
  protected override apply(
    ...parameters: Parameters<AbstractAgent["apply"]>
  ): ReturnType<AbstractAgent["apply"]> {
    return super.apply(...parameters).pipe(
      map((mutation) => ({
        ...mutation,
        ...(mutation.messages && {
          messages: mutation.messages.map((message) => ({ ...message })),
        }),
      }))
    )
  }

  run({ threadId, runId, messages }: RunAgentInput): Observable<BaseEvent> {
    return new Observable((subscriber) => {
      let isActive = true
      const play = async () => {
        subscriber.next({
          type: EventType.RUN_STARTED,
          threadId,
          runId,
        } as BaseEvent)
        const last = messages.at(-1)
        if (last?.role === "user") {
          for await (const event of answer(last, this.desk)) {
            if (!isActive) return
            subscriber.next(event)
          }
        }
        subscriber.next({
          type: EventType.RUN_FINISHED,
          threadId,
          runId,
        } as BaseEvent)
        subscriber.complete()
      }
      play().catch((cause: unknown) => subscriber.error(cause))
      return () => {
        isActive = false
      }
    })
  }
}
