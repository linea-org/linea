"use client"

import type {
  ApprovalRequest,
  CreateMessage,
  DecideApprovalRequest,
  Message,
} from "@linealabs/sdk/user"
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { showHiddenCharacters } from "../components/show-hidden-characters.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import { useConversation } from "../index.js"
import {
  ApprovalCard,
  endedAt,
  outcomeLabel,
  OutcomeIcon,
  resolveLabels,
  type ApprovalCardCustomization,
} from "./approval-card.js"
import { className } from "./class-name.js"
import { Icon } from "./icons.js"
import {
  RunStatus,
  type RunStatusClassNames,
  type RunStatusLabels,
} from "./run-status.js"
import { formatTime } from "./time.js"
import { resolveStatus } from "./use-approval-card.js"
import { useApprovalFeed } from "./use-approval-feed.js"

/** The conversation's own words. Its approvals and runs have `labels` of their own. */
export type ConversationViewLabels = {
  /** Names a Conversation that has no title, for screen readers. */
  conversation: string
  you: string
  assistant: string
  message: string
  send: string
  sendFailed: string
  loading: string
  loadFailed: string
  tryAgain: string
  waiting: (count: number) => string
}

const defaultLabels: ConversationViewLabels = {
  conversation: "Conversation",
  you: "You",
  assistant: "Assistant",
  message: "Write a message",
  send: "Send",
  sendFailed: "Your message was not sent",
  loading: "Loading messages",
  loadFailed: "Messages could not be loaded",
  tryAgain: "Try again",
  waiting: (count) => `${count} waiting for you`,
}

/** Your class names for the parts of the conversation, added to the built-in ones. */
export type ConversationViewClassNames = Partial<
  Record<
    | "root"
    | "turns"
    | "turn"
    | "author"
    | "dock"
    | "composer"
    | "input"
    | "send",
    string
  >
>

/** The parts of the conversation you can replace. `Message` draws the text of one, as Markdown for example; `Empty` shows before the first. */
export type ConversationViewComponents = {
  Message?: ComponentType<{ message: Message }>
  Empty?: ComponentType<{
    sendMessage: (input: CreateMessage) => Promise<Message>
  }>
}

/** The Conversation to show. `approval` and `run` change the cards and run lines inside it. */
export type ConversationViewProps = {
  conversationId: string
  onSend?: (message: Message) => void
  onError?: (error: unknown) => void
  classNames?: ConversationViewClassNames
  components?: ConversationViewComponents
  labels?: Partial<ConversationViewLabels>
  approval?: ApprovalCardCustomization
  run?: { classNames?: RunStatusClassNames; labels?: Partial<RunStatusLabels> }
}

function PlainMessage({ message }: { message: Message }): ReactNode {
  return <p dir="auto">{message.content}</p>
}

function AnsweredApproval({
  request,
  isYours,
  labels,
}: Readonly<{
  request: ApprovalRequest
  isYours: boolean
  labels: ApprovalCardCustomization["labels"]
}>): ReactNode {
  const status = resolveStatus(request)
  const isDecidedByYou = isYours || request.decision?.decidedBy === "end_user"
  const time = endedAt(request)
  return (
    <div className="linea-conversation-outcome" data-status={status}>
      <OutcomeIcon status={status} />
      <span dir="auto">{showHiddenCharacters(request.display.title)}</span>{" "}
      <b>{outcomeLabel({ status, isDecidedByYou }, resolveLabels(labels))}</b>
      {time ? (
        <time dateTime={time} suppressHydrationWarning>
          {formatTime(time)}
        </time>
      ) : null}
    </div>
  )
}

type ComposerProps = {
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  isDisabled: boolean
  onSend: (content: string) => Promise<unknown>
  classNames: ConversationViewClassNames
  text: ConversationViewLabels
}

function Composer({
  inputRef,
  isDisabled,
  onSend,
  classNames,
  text,
}: Readonly<ComposerProps>): ReactNode {
  const [draft, setDraft] = useState("")
  const [hasFailed, setHasFailed] = useState(false)
  const canSend = !isDisabled && draft.trim() !== ""

  async function send() {
    if (!canSend) return
    const content = draft.trim()
    setDraft("")
    setHasFailed(false)
    try {
      await onSend(content)
    } catch {
      // The text goes back unless the user has started another message.
      setDraft((current) => current || content)
      setHasFailed(true)
    }
  }
  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void send()
  }
  function onKeyDown(event: KeyboardEvent) {
    // Enter also picks a word in an input method, as for Japanese.
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return
    event.preventDefault()
    void send()
  }

  return (
    <>
      {hasFailed ? (
        <p className="linea-conversation-failure" role="alert">
          {text.sendFailed}
        </p>
      ) : null}
      <form
        className={className("linea-composer", classNames.composer)}
        onSubmit={onSubmit}
      >
        <textarea
          ref={inputRef}
          className={className("linea-composer-input", classNames.input)}
          rows={1}
          aria-label={text.message}
          placeholder={text.message}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={onKeyDown}
        />
        <button
          type="submit"
          className={className("linea-composer-send", classNames.send)}
          aria-label={text.send}
          aria-disabled={!canSend}
        >
          <Icon name="send" />
        </button>
      </form>
    </>
  )
}

/**
 * A Conversation with its message box. A waiting approval sits on top of the box until it is answered, then joins the messages.
 * Give it a height: it fills its container and scrolls inside. The API does not stream replies, so each appears when its run is done.
 *
 * @example
 * import { ConversationView } from "@linealabs/sdk-react/ui"
 *
 * export function Chat({ conversationId }: { conversationId: string }) {
 *   return (
 *     <div style={{ height: "100dvh" }}>
 *       <ConversationView conversationId={conversationId} />
 *     </div>
 *   )
 * }
 */
export function ConversationView(
  props: Readonly<ConversationViewProps>
): ReactNode {
  const { key } = useUserScope()
  // Another Conversation or user starts with an empty message box.
  return <View key={`${key}/${props.conversationId}`} {...props} />
}

function View({
  conversationId,
  onSend,
  onError,
  classNames = {},
  components = {},
  labels,
  approval = {},
  run = {},
}: Readonly<ConversationViewProps>): ReactNode {
  const { conversation, messages, isSending, error, refresh, sendMessage } =
    useConversation(conversationId)
  const { requests, pending, connection, decide } = useApprovalFeed(
    conversationId,
    onError
  )
  const { isCurrent } = useUserScope()
  const text = { ...defaultLabels, ...labels }
  const [yours, setYours] = useState<ReadonlySet<string>>(new Set())
  const [sendError, setSendError] = useState<unknown>()
  const [sends, setSends] = useState(0)
  const headingId = useId()
  const input = useRef<HTMLTextAreaElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const turns = useRef<HTMLDivElement>(null)
  const isInDock = useRef(false)
  const isAtEnd = useRef(true)
  const report = useRef(onError)
  useEffect(() => {
    report.current = onError
  })
  useEffect(() => {
    if (error !== undefined) report.current?.(error)
  }, [error])

  const attached = pending[0]
  useEffect(() => {
    // The answered card left with the user's focus in it.
    if (!isInDock.current || dock.current?.contains(document.activeElement))
      return
    isInDock.current = false
    input.current?.focus()
  }, [attached?.id])

  const loaded = conversation !== undefined
  useLayoutEffect(() => {
    // Follows the end, unless the user has scrolled up to read.
    if (turns.current && isAtEnd.current)
      turns.current.scrollTop = turns.current.scrollHeight
  }, [messages, requests, attached?.id, loaded])

  useEffect(() => {
    // The card on the message box takes room from the messages as it grows.
    const box = turns.current
    if (!box || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => {
      if (isAtEnd.current) box.scrollTop = box.scrollHeight
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [loaded])

  async function send(message: CreateMessage) {
    isAtEnd.current = true
    setSendError(undefined)
    setSends((count) => count + 1)
    try {
      const sent = await sendMessage(message)
      if (isCurrent()) onSend?.(sent)
      return sent
    } catch (cause) {
      setSendError(cause)
      throw cause
    } finally {
      setSends((count) => count - 1)
    }
  }
  async function answer(id: string, decision: DecideApprovalRequest) {
    await decide(id, decision)
    setYours((current) => new Set(current).add(id))
  }

  const replied = new Set(
    messages.map((message) => message.respondsToMessageId)
  )
  const answered = requests.filter((request) => request.status !== "pending")
  const runs = new Set(
    messages.flatMap(({ role, executionId }) =>
      role === "user" && executionId ? [executionId] : []
    )
  )
  const outcomes = (isShown: (request: ApprovalRequest) => boolean) =>
    answered
      .filter(isShown)
      .map((request) => (
        <AnsweredApproval
          key={request.id}
          request={request}
          isYours={yours.has(request.id)}
          labels={approval.labels}
        />
      ))
  const MessageText = components.Message ?? PlainMessage
  const Empty = components.Empty
  // `error` has the failure of a send too, a moment before `sendError` does.
  const loadError = error === sendError || sends > 0 ? undefined : error
  const loadNotice =
    loadError === undefined ? null : (
      <div className="linea-notice" role="alert">
        {text.loadFailed}
        <button type="button" onClick={() => void refresh()}>
          {text.tryAgain}
        </button>
      </div>
    )

  return (
    <section
      className={className("linea linea-conversation", classNames.root)}
      aria-label={conversation?.title ?? text.conversation}
    >
      {loaded ? (
        <div
          ref={turns}
          className={className("linea-conversation-turns", classNames.turns)}
          role="log"
          aria-label={conversation.title ?? text.conversation}
          tabIndex={0}
          onScroll={({ currentTarget: box }) => {
            isAtEnd.current =
              box.scrollHeight - box.scrollTop - box.clientHeight < 48
          }}
        >
          {messages.length === 0 && Empty ? <Empty sendMessage={send} /> : null}
          {messages.map((message) => (
            <div
              key={message.id}
              className={className("linea-turn", classNames.turn)}
              data-role={message.role}
            >
              <b className={className("linea-turn-author", classNames.author)}>
                {message.role === "user" ? text.you : text.assistant}
              </b>{" "}
              <div className="linea-turn-body">
                <MessageText message={message} />
                {message.role === "user" && message.executionId ? (
                  <>
                    {outcomes(
                      (request) => request.executionId === message.executionId
                    )}
                    {replied.has(message.id) ? null : (
                      <RunStatus
                        {...run}
                        executionId={message.executionId}
                        onError={onError}
                        onFinish={() => void refresh()}
                      />
                    )}
                  </>
                ) : null}
              </div>
            </div>
          ))}
          {outcomes((request) => !runs.has(request.executionId))}
          {loadNotice}
        </div>
      ) : (
        <div className="linea-conversation-turns">
          {loadNotice ?? (
            <p className="linea-note" role="status">
              {text.loading}
            </p>
          )}
        </div>
      )}
      <div
        ref={dock}
        className={className("linea-dock", classNames.dock)}
        data-attached={attached !== undefined}
        onFocus={() => {
          isInDock.current = true
        }}
        onBlur={() => {
          isInDock.current = false
        }}
      >
        {attached ? (
          <div role="group" aria-labelledby={headingId}>
            <h2
              id={headingId}
              className={
                pending.length > 1
                  ? "linea-dock-count"
                  : "linea-visually-hidden"
              }
            >
              <span role="status">{text.waiting(pending.length)}</span>
            </h2>
            <ApprovalCard
              key={attached.id}
              {...approval}
              request={attached}
              connection={connection}
              onError={onError}
              onDecide={(decision) => answer(attached.id, decision)}
            />
          </div>
        ) : null}
        <Composer
          inputRef={input}
          isDisabled={!loaded || isSending}
          onSend={(content) => send({ content })}
          classNames={classNames}
          text={text}
        />
      </div>
    </section>
  )
}
