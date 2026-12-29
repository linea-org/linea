import {
  AbstractAgent,
  EventType,
  type BaseEvent,
  type Message,
  type RunAgentInput,
} from "@copilotkit/react-core/v2"
import { LINEA_APPROVAL_ACTION_NAME } from "@linealabs/sdk-react/copilotkit"
import { Observable } from "rxjs"

const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

// What the agent says back: the approval card for the id in the message, or how to get one.
function reply(message: Message): BaseEvent[] {
  const content = typeof message.content === "string" ? message.content : ""
  const approvalRequestId = uuid.exec(content)?.[0]
  if (!approvalRequestId) {
    const messageId = crypto.randomUUID()
    return [
      { type: EventType.TEXT_MESSAGE_START, messageId, role: "assistant" },
      {
        type: EventType.TEXT_MESSAGE_CONTENT,
        messageId,
        delta:
          "Send me the id of a pending Approval Request to decide it here.",
      },
      { type: EventType.TEXT_MESSAGE_END, messageId },
    ] as BaseEvent[]
  }
  const toolCallId = crypto.randomUUID()
  const messageId = crypto.randomUUID()
  return [
    { type: EventType.TEXT_MESSAGE_START, messageId, role: "assistant" },
    {
      type: EventType.TEXT_MESSAGE_CONTENT,
      messageId,
      delta: `Approval Request ${approvalRequestId} shows below if your signed-in session can see it.`,
    },
    { type: EventType.TEXT_MESSAGE_END, messageId },
    {
      type: EventType.TOOL_CALL_START,
      toolCallId,
      toolCallName: LINEA_APPROVAL_ACTION_NAME,
    },
    {
      type: EventType.TOOL_CALL_ARGS,
      toolCallId,
      delta: JSON.stringify({ approvalRequestId }),
    },
    { type: EventType.TOOL_CALL_END, toolCallId },
  ] as BaseEvent[]
}

/**
 * Stands in for your Copilot backend, in the browser and with no model: it
 * answers a chat turn by calling the tool the Linea adapter renders.
 */
export class ApprovalAgent extends AbstractAgent {
  run({ threadId, runId, messages }: RunAgentInput): Observable<BaseEvent> {
    const last = messages.at(-1)
    const events = [
      { type: EventType.RUN_STARTED, threadId, runId },
      ...(last?.role === "user" ? reply(last) : []),
      { type: EventType.RUN_FINISHED, threadId, runId },
    ] as BaseEvent[]
    return new Observable((subscriber) => {
      for (const event of events) subscriber.next(event)
      subscriber.complete()
    })
  }
}
