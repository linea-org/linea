"use client"

import type {
  ApprovalRequest,
  Conversation,
  CreateMessage,
  DecideApprovalRequest,
  Execution,
  Message,
} from "@linealabs/sdk/user"
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react"
import { showHiddenCharacters } from "../components/show-hidden-characters.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import {
  useConversation,
  useDecision,
  useLineaUser,
  type DecisionState,
} from "../index.js"
import {
  ApprovalCard,
  endedAt,
  LocalTime,
  outcomeData,
  outcomeLabel,
  OutcomeIcon,
  resolveLabels,
  type ApprovalCardCustomization,
} from "./approval-card.js"
import { className } from "./class-name.js"
import { Icon } from "./icons.js"
import {
  FollowedRun,
  type RunStatusClassNames,
  type RunStatusLabels,
} from "./run-status.js"
import { resolveStatus } from "./use-approval-card.js"
import { useApprovalFeed } from "./use-approval-feed.js"
import { useDockedRequest } from "./use-docked-request.js"
import { useIsMounted } from "./use-is-mounted.js"
import { useIsomorphicLayoutEffect } from "./use-isomorphic-layout-effect.js"
import { useRequestRoom } from "./use-request-room.js"
import { useUnsentMessages, type UnsentMessage } from "./use-unsent-messages.js"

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
  /** Drops a message that was not sent. */
  discard: string
  pending: (count: number) => string
  /** Goes from a request that has ended to the next one. */
  showNext: string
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
  discard: "Discard",
  pending: (count) => `${count} waiting for you`,
  showNext: "Show next",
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

/** The parts of the conversation you can replace. `Message` draws the text of one, as Markdown for example; `Empty` shows before the first. A message `Empty` sends is offered again when it fails; while one is being sent, `sendMessage` returns that one. */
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

function nameOf(conversation: Conversation | undefined, unnamed: string) {
  return conversation?.title
    ? showHiddenCharacters(conversation.title)
    : unnamed
}

function PlainMessage({ message }: Readonly<{ message: Message }>): ReactNode {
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
    <div
      className="linea-conversation-outcome"
      {...outcomeData({ request, status })}
    >
      <OutcomeIcon request={request} status={status} />
      <span dir="auto">{showHiddenCharacters(request.display.title)}</span>{" "}
      <b>
        {outcomeLabel(
          { request, status, isDecidedByYou },
          resolveLabels(labels)
        )}
      </b>
      {time ? <LocalTime iso={time} /> : null}
    </div>
  )
}

type ComposerProps = {
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  isDisabled: boolean
  /** A message with its key for the API. */
  prepare: (content: string) => UnsentMessage
  onSend: (message: UnsentMessage) => Promise<unknown>
  /** Takes a message that failed when its text has no place in the box. */
  onKeep: (message: UnsentMessage) => void
  classNames: ConversationViewClassNames
  text: ConversationViewLabels
}

function Composer({
  inputRef,
  isDisabled,
  prepare,
  onSend,
  onKeep,
  classNames,
  text,
}: Readonly<ComposerProps>): ReactNode {
  const [draft, setDraft] = useState("")
  const latestDraft = useRef(draft)
  // The message that failed and went back in the box, until the user changes it.
  const returned = useRef<UnsentMessage>(undefined)
  const isMounted = useIsMounted()
  const latestKeep = useRef(onKeep)
  const canSend = !isDisabled && draft.trim() !== ""
  const changeDraft = (next: string, message?: UnsentMessage) => {
    latestDraft.current = next
    returned.current = message
    setDraft(next)
  }
  useEffect(() => {
    latestKeep.current = onKeep
  })
  useEffect(
    () => () => {
      if (returned.current) latestKeep.current(returned.current)
    },
    []
  )

  async function send() {
    if (!canSend) return
    const message = returned.current ?? prepare(draft.trim())
    changeDraft("")
    try {
      await onSend(message)
    } catch {
      // The text goes back, unless the user has started another message or left.
      if (isMounted.current && latestDraft.current === "")
        changeDraft(message.message.content, message)
      else onKeep(message)
    }
  }
  function onSubmit(event: SyntheticEvent) {
    event.preventDefault()
    void send()
  }
  function onKeyDown(event: KeyboardEvent) {
    // Enter also picks a word in an input method, as for Japanese. Safari only says so with this key code.
    const isComposing =
      event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
    if (event.key !== "Enter" || event.shiftKey || isComposing) return
    event.preventDefault()
    void send()
  }

  return (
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
        onChange={(event) => changeDraft(event.currentTarget.value)}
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
  )
}

type UnsentRowProps = {
  unsent: UnsentMessage
  isDisabled: boolean
  onRetry: () => void
  onDiscard: () => void
  text: ConversationViewLabels
}

function UnsentRow({
  unsent,
  isDisabled,
  onRetry,
  onDiscard,
  text,
}: Readonly<UnsentRowProps>): ReactNode {
  const contentId = useId()
  return (
    <div className="linea-conversation-unsent">
      <p id={contentId} dir="auto">
        {unsent.message.content}
      </p>
      <button
        type="button"
        aria-describedby={contentId}
        aria-disabled={isDisabled}
        onClick={isDisabled ? undefined : onRetry}
      >
        {text.tryAgain}
      </button>
      <button type="button" aria-describedby={contentId} onClick={onDiscard}>
        {text.discard}
      </button>
    </div>
  )
}

type UnsentListProps = {
  unsent: readonly UnsentMessage[]
  isDisabled: boolean
  onRetry: (one: UnsentMessage) => void
  onDiscard: (one: UnsentMessage) => void
  text: ConversationViewLabels
}

function UnsentList({
  unsent,
  onRetry,
  onDiscard,
  ...row
}: Readonly<UnsentListProps>): ReactNode {
  const list = useRef<HTMLDivElement>(null)
  useIsomorphicLayoutEffect(() => {
    // The alert above the list is about the newest.
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [unsent.length])
  if (unsent.length === 0) return null
  return (
    <div ref={list} className="linea-conversation-unsent-list">
      {unsent.map((one) => (
        <UnsentRow
          {...row}
          key={one.idempotencyKey}
          unsent={one}
          onRetry={() => onRetry(one)}
          onDiscard={() => onDiscard(one)}
        />
      ))}
    </div>
  )
}

/**
 * A Conversation with its message box. A pending approval sits on top of the box until it is answered, then joins the messages.
 * With more than one, the answered one stays until the user asks for the next, so nobody answers a request they have not read.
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
  // Above the Conversation, so an answer is still sent when the user goes to another one.
  const { decide } = useDecision()
  // Another Conversation or user starts with an empty message box.
  return (
    <View key={`${key}/${props.conversationId}`} {...props} decide={decide} />
  )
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
  decide: sendDecision,
}: Readonly<ConversationViewProps & Pick<DecisionState, "decide">>): ReactNode {
  const { conversation, messages, error, refresh, sendMessage } =
    useConversation(conversationId)
  const { requests, pending, connection, decide } = useApprovalFeed(
    conversationId,
    onError,
    sendDecision
  )
  const { docked, hasEnded, showNext, letGo } = useDockedRequest(
    requests,
    pending
  )
  const { isCurrent } = useUserScope()
  const text = { ...defaultLabels, ...labels }
  const name = nameOf(conversation, text.conversation)
  const [yours, setYours] = useState<ReadonlySet<string>>(new Set())
  // Not the hook's, which ends before `sendError` is set.
  const [isSending, setIsSending] = useState(false)
  const [sendError, setSendError] = useState<unknown>()
  const [hasFailed, setHasFailed] = useState(false)
  const client = useLineaUser()
  const { unsent, keep, discard } = useUnsentMessages(conversationId)
  const isMounted = useIsMounted()
  const sending = useRef<Promise<Message>>(undefined)
  // The runs of messages sent from here, and whether an older one has had its reply looked for.
  const ownRuns = useRef(new Set<string>())
  const hasLookedForReply = useRef(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const requestRoom = useRequestRoom(dock, docked?.id)
  const dockHeading = useRef<HTMLHeadingElement>(null)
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

  const keepFocus = useCallback((next: HTMLElement | null) => {
    if (!isInDock.current || dock.current?.contains(document.activeElement))
      return
    isInDock.current = false
    next?.focus()
  }, [])
  // What the user was on has gone: the card, or a message that was not sent.
  useEffect(
    () => keepFocus(dockHeading.current ?? input.current),
    [docked?.id, keepFocus]
  )
  useEffect(() => keepFocus(input.current), [unsent, keepFocus])

  const loaded = conversation !== undefined
  useIsomorphicLayoutEffect(() => {
    // Follows the end, unless the user has scrolled up to read.
    if (turns.current && isAtEnd.current)
      turns.current.scrollTop = turns.current.scrollHeight
  }, [messages, requests, docked?.id, loaded])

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

  // One at a time, so a second press of a button sends nothing more.
  function send(unsentMessage: UnsentMessage): Promise<Message> {
    sending.current ??= deliver(unsentMessage).finally(() => {
      sending.current = undefined
    })
    return sending.current
  }
  async function deliver({
    message,
    idempotencyKey,
  }: UnsentMessage): Promise<Message> {
    isAtEnd.current = true
    setIsSending(true)
    setSendError(undefined)
    setHasFailed(false)
    try {
      const sent = await sendMessage(message, { idempotencyKey })
      if (sent.executionId) ownRuns.current.add(sent.executionId)
      letGo()
      if (isCurrent()) onSend?.(sent)
      return sent
    } catch (cause) {
      setSendError(cause)
      setHasFailed(true)
      // Otherwise it is reported as the error of `useConversation`.
      if (!isMounted.current && isCurrent()) report.current?.(cause)
      throw cause
    } finally {
      setIsSending(false)
    }
  }
  const prepare = (message: CreateMessage): UnsentMessage => ({
    message,
    idempotencyKey: client.newIdempotencyKey(),
  })
  async function retry(one: UnsentMessage) {
    try {
      await send(one)
      discard(one.idempotencyKey)
    } catch {
      // It stays, and the alert says so again.
    }
  }
  async function sendFromEmpty(message: CreateMessage) {
    const isRepeat = sending.current !== undefined
    const prepared = prepare(message)
    try {
      return await send(prepared)
    } catch (cause) {
      if (!isRepeat) keep(prepared)
      throw cause
    }
  }
  function onRunFinish({ id, status }: Execution, wasSeenRunning: boolean) {
    // A run that had ended already was read with its reply, unless it ended between the two reads. One look settles that for all of them.
    const isNews = wasSeenRunning || ownRuns.current.has(id)
    if (!isNews && (status !== "succeeded" || hasLookedForReply.current)) return
    hasLookedForReply.current = true
    void refresh()
  }
  async function answer(id: string, decision: DecideApprovalRequest) {
    await decide(id, decision)
    setYours((current) => new Set(current).add(id))
  }

  const replied = new Set(
    messages.map((message) => message.respondsToMessageId)
  )
  const answered = requests.filter(
    (request) => request.status !== "pending" && request.id !== docked?.id
  )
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
  const loadError = error === sendError || isSending ? undefined : error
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
      aria-label={name}
    >
      {loaded ? (
        <div
          ref={turns}
          className={className("linea-conversation-turns", classNames.turns)}
          role="log"
          aria-label={name}
          tabIndex={0}
          onScroll={({ currentTarget: box }) => {
            isAtEnd.current =
              box.scrollHeight - box.scrollTop - box.clientHeight < 48
          }}
        >
          {messages.length === 0 && Empty ? (
            <Empty sendMessage={sendFromEmpty} />
          ) : null}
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
                      <FollowedRun
                        {...run}
                        executionId={message.executionId}
                        onError={onError}
                        onFinish={onRunFinish}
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
          {loadNotice ?? <output className="linea-note">{text.loading}</output>}
        </div>
      )}
      <div
        ref={dock}
        className={className("linea-dock", classNames.dock)}
        style={requestRoom}
        data-attached={docked !== undefined}
        onFocus={() => {
          isInDock.current = true
        }}
        onBlur={() => {
          isInDock.current = false
        }}
      >
        {docked ? (
          <div key={docked.id} className="linea-dock-approval">
            <div
              className={
                pending.length > 1 || (hasEnded && pending.length > 0)
                  ? "linea-dock-count"
                  : "linea-visually-hidden"
              }
            >
              <h2 ref={dockHeading} tabIndex={-1}>
                <output>{text.pending(pending.length)}</output>
              </h2>
              {hasEnded && pending.length > 0 ? (
                <button type="button" onClick={showNext}>
                  {text.showNext}
                </button>
              ) : null}
            </div>
            <ApprovalCard
              {...approval}
              request={docked}
              connection={connection}
              onError={onError}
              onDecide={(decision) => answer(docked.id, decision)}
            />
          </div>
        ) : null}
        {!isSending && (hasFailed || unsent.length > 0) ? (
          <p className="linea-conversation-failure" role="alert">
            {text.sendFailed}
          </p>
        ) : null}
        <UnsentList
          unsent={unsent}
          isDisabled={!loaded || isSending}
          onRetry={(one) => void retry(one)}
          onDiscard={(one) => discard(one.idempotencyKey)}
          text={text}
        />
        <Composer
          inputRef={input}
          isDisabled={!loaded || isSending}
          prepare={(content) => prepare({ content })}
          onSend={send}
          onKeep={keep}
          classNames={classNames}
          text={text}
        />
      </div>
    </section>
  )
}
