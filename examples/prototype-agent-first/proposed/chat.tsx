// PROPOSED, not part of the Linea SDK: one component for a whole agent chat, built from the designed SDK components.
import type { LineaUser, Message } from "@linealabs/sdk/user"
import { LineaUserProvider, useLineaUser } from "@linealabs/sdk-react"
import {
  ConversationView,
  type ConversationViewComponents,
} from "@linealabs/sdk-react/ui"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from "react"
import { toWords, type Step, type StepStatus } from "./run.ts"
import { chatClient, isSignedOut, signIn } from "./session.ts"
import "./chat.css"

const stepPollMs = 700

const stepText: Record<Exclude<StepStatus, "waiting" | "rejected">, string> = {
  running: "Running",
  done: "Done",
  refused: "Not done",
  failed: "Failed",
  unknown: "Unknown, check before retrying",
}

function describe({ status, approval }: Step): string {
  const who = approval?.by === "user" ? "you" : "the team"
  if (status === "waiting") return `Waiting for ${who}`
  if (status === "rejected") {
    return approval?.hasTimedOut
      ? "Not answered in time, not run"
      : `Rejected by ${who}, not run`
  }
  return status === "done" && approval
    ? `Done, approved by ${who}`
    : stepText[status]
}

function toText(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value)
}

/** The steps of a run, read again until it ends. */
function useSteps(executionId: string): Step[] {
  const client = useLineaUser()
  const [steps, setSteps] = useState<Step[]>([])
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = async () => {
      let hasEnded = false
      try {
        const { current } = await client.executions.get(executionId, {
          signal: controller.signal,
        })
        const output = current.output as { steps?: Step[] } | null
        setSteps(output?.steps ?? [])
        hasEnded = current.completedAt !== null
      } catch {
        // ConversationView follows the same run and reports what goes wrong.
      }
      if (!hasEnded && !controller.signal.aborted) {
        timer = setTimeout(() => void read(), stepPollMs)
      }
    }
    void read()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [client, executionId])
  return steps
}

// Steps and results arrive after the message they belong to, and ConversationView only follows the messages.
function useFollowEnd(steps: Step[]): RefObject<HTMLElement | null> {
  const element = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const box = element.current?.closest(".linea-conversation-turns")
    if (!element.current || !box) return
    const added = element.current.offsetHeight + 48
    const below = box.scrollHeight - box.scrollTop - box.clientHeight
    // Further up than what was added means that the user is reading there.
    if (below <= added) box.scrollTop = box.scrollHeight
  }, [steps])
  return element
}

function Steps({ executionId }: Readonly<{ executionId: string }>): ReactNode {
  const steps = useSteps(executionId)
  const list = useFollowEnd(steps)
  if (steps.length === 0) return null
  return (
    <ul
      ref={list as RefObject<HTMLUListElement | null>}
      className="linea-steps"
      aria-label="Progress"
    >
      {steps.map((step) => (
        <li key={step.id} data-status={step.status}>
          <span>{step.approval?.question ?? toWords(step.tool)}</span>
          <code>
            {Object.entries(step.input as object)
              .map(([name, value]) => `${name} ${toText(value)}`)
              .join(", ")}
          </code>
          <b>{describe(step)}</b>
        </li>
      ))}
    </ul>
  )
}

/** `result` is whatever your tool returned, so check it before you draw it. */
export type ResultComponents = Record<
  string,
  ComponentType<{ result: unknown }>
>

const noResults: ResultComponents = {}
const Results = createContext(noResults)

/** What the last tool answered, when that is what the reply is about. */
function Result({ executionId }: Readonly<{ executionId: string }>): ReactNode {
  const steps = useSteps(executionId)
  const card = useFollowEnd(steps)
  const results = useContext(Results)
  const last = steps.at(-1)
  if (last?.status !== "done" || !last.result) return null
  const { result } = last
  const Own = results[last.tool]
  if (Own) {
    return (
      <section
        ref={card}
        className="linea-result"
        aria-label={`${toWords(last.tool)} result`}
      >
        <Own result={result} />
      </section>
    )
  }
  const rows = Object.entries(typeof result === "object" ? result : { result })
  return (
    <section
      ref={card}
      className="linea-approval linea-result"
      aria-label={`${toWords(last.tool)} result`}
    >
      <dl className="linea-approval-details">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{toWords(name)}</dt>
            <dd>{toText(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function ChatMessage({ message }: Readonly<{ message: Message }>): ReactNode {
  const { role, content, executionId } = message
  const Extra = role === "user" ? Steps : Result
  return (
    <>
      <p dir="auto">{content}</p>
      {executionId ? <Extra executionId={executionId} /> : null}
    </>
  )
}

/** The simulated API knows an agent by the id of its Workflow. */
async function workflowIdFor(agent: string): Promise<string> {
  const response = await fetch(`/proposed/agents/${encodeURIComponent(agent)}`)
  const body: unknown = await response.json()
  if (!response.ok) throw new Error((body as { error: string }).error)
  return (body as { workflowId: string }).workflowId
}

async function startConversation(
  client: LineaUser,
  agent: string
): Promise<string> {
  const workflowId = await workflowIdFor(agent)
  return (await client.conversations.create({ workflowId })).id
}

/** Opens the newest conversation with this agent, so a reload carries on where the user was. */
async function open(client: LineaUser, agent: string): Promise<string> {
  const workflowId = await workflowIdFor(agent)
  if (!(await client.session.get())) await signIn(client)
  const { data } = await client.conversations.list()
  const newest = data.find((one) => one.workflowId === workflowId)
  return newest?.id ?? (await startConversation(client, agent))
}

export type LineaChatProps = {
  /** The `name` in your agent file. */
  agent: string
  /** Messages to offer before the first one. */
  suggestions?: string[]
  /** Your own component for what a tool returned, by the tool's name. Others are shown as a list. */
  results?: ResultComponents
}

const noSuggestions: string[] = []
const Suggestions = createContext(noSuggestions)

type EmptyProps = ComponentProps<
  NonNullable<ConversationViewComponents["Empty"]>
>

function Empty({ sendMessage }: Readonly<EmptyProps>): ReactNode {
  return (
    <div className="linea-suggestions">
      <h3>What do you need?</h3>
      {useContext(Suggestions).map((content) => (
        <button
          key={content}
          type="button"
          onClick={() => {
            // ConversationView offers it again when this fails.
            sendMessage({ content }).catch(() => undefined)
          }}
        >
          {content}
        </button>
      ))}
    </div>
  )
}

const components: ConversationViewComponents = { Message: ChatMessage, Empty }

/** A chat with an agent: messages, progress, results and approvals. It fills its container. */
export function LineaChat(props: Readonly<LineaChatProps>): ReactNode {
  // Another agent is another chat. Nothing of the one before may stay.
  return <AgentChat key={props.agent} {...props} />
}

function AgentChat({
  agent,
  suggestions = noSuggestions,
  results = noResults,
}: Readonly<LineaChatProps>): ReactNode {
  const [client] = useState(chatClient)
  const [conversationId, setConversationId] = useState<string>()
  const [problem, setProblem] = useState<string>()
  const report = useCallback(
    (cause: unknown) => {
      if (isSignedOut(cause)) void signIn(client)
      else setProblem(cause instanceof Error ? cause.message : String(cause))
    },
    [client]
  )
  useEffect(() => {
    let isCurrent = true
    open(client, agent).then(
      (id) => isCurrent && setConversationId(id),
      (cause: unknown) => isCurrent && report(cause)
    )
    return () => {
      isCurrent = false
    }
  }, [client, agent, report])

  if (!conversationId) {
    return (
      <div className="linea linea-chat-blank">
        {problem ? (
          <p role="alert">{problem}</p>
        ) : (
          <output className="linea-note">Loading</output>
        )}
      </div>
    )
  }
  return (
    <LineaUserProvider client={client}>
      <div className="linea linea-chat">
        <header>
          <h2>{toWords(agent)}</h2>
          <button
            type="button"
            onClick={() => {
              startConversation(client, agent).then(setConversationId, report)
            }}
          >
            New chat
          </button>
        </header>
        <Suggestions value={suggestions}>
          <Results value={results}>
            <ConversationView
              conversationId={conversationId}
              components={components}
              labels={{ assistant: toWords(agent) }}
              onError={(cause) => {
                // It shows its own errors. Only a session that has ended needs something from here.
                if (isSignedOut(cause)) report(cause)
              }}
            />
          </Results>
        </Suggestions>
      </div>
    </LineaUserProvider>
  )
}
