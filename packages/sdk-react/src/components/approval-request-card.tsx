"use client"

import { useState, type ReactNode } from "react"
import type { ApprovalRequest } from "@linealabs/sdk/user"
import { showHiddenCharacters } from "./show-hidden-characters.js"

/** The display state of an Approval Request card. */
export type ApprovalRequestPresentationState =
  | "pending"
  | "approved"
  | "rejected"
  | "timeout-decided"
  | "cancelled"
  | "reconnecting"
  | "error"

/** Everything a custom `render` needs to draw one Approval Request. */
export type ApprovalRequestPresentation = {
  request: ApprovalRequest
  state: ApprovalRequestPresentationState
  label: string
  tone: "neutral" | "positive" | "negative" | "warning"
  isActionable: boolean
  error: unknown
}

/** The `request` to show, its handlers and an optional `render` override. */
export type ApprovalRequestCardProps = {
  request: ApprovalRequest
  connection?: "ready" | "reconnecting" | "error"
  error?: unknown
  onApprove?: (comment: string | undefined) => void | Promise<unknown>
  onReject?: (comment: string | undefined) => void | Promise<unknown>
  render?: (presentation: ApprovalRequestPresentation) => ReactNode
}

const presentationMetadata = {
  pending: { label: "Approval required", tone: "warning", actionable: true },
  approved: { label: "Approved", tone: "positive", actionable: false },
  rejected: { label: "Rejected", tone: "negative", actionable: false },
  "timeout-decided": {
    label: "Decided after timeout",
    tone: "neutral",
    actionable: false,
  },
  cancelled: { label: "Cancelled", tone: "neutral", actionable: false },
  reconnecting: { label: "Reconnecting", tone: "neutral", actionable: false },
  error: {
    label: "Unable to load approval",
    tone: "negative",
    actionable: false,
  },
} satisfies Record<
  ApprovalRequestPresentationState,
  {
    label: string
    tone: ApprovalRequestPresentation["tone"]
    actionable: boolean
  }
>

function resolveState(
  request: ApprovalRequest,
  connection: ApprovalRequestCardProps["connection"],
  error: unknown
): ApprovalRequestPresentationState {
  if (error !== undefined || connection === "error") return "error"
  if (connection === "reconnecting") return "reconnecting"
  if (request.status === "cancelled") return "cancelled"
  if (request.status === "pending") return "pending"
  if (request.decision?.reason === "timeout") return "timeout-decided"
  return request.decision?.outcome ?? "error"
}

// What a pending card shows after a decision failed; it keeps its buttons, so the user can try again.
const failedDecision = { label: "Decision failed", tone: "negative" } as const

function errorMessage(error: unknown): string | undefined {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  return undefined
}

/**
 * Shows one Approval Request with approve and reject controls; unstyled, so pass `render` to draw your own.
 * After a failed decision the default card says so and keeps its controls, so the user can try again.
 * The default card shows hidden and bidirectional characters as codes such as `[U+202E]`; `render` gets the request unchanged, so put its text through {@link showHiddenCharacters}.
 *
 * @example
 * const { decide } = useDecision()
 *
 * return (
 *   <ApprovalRequestCard
 *     request={request}
 *     onApprove={(comment) => decide(request.id, { decision: "approved", comment })}
 *     onReject={(comment) => decide(request.id, { decision: "rejected", comment })}
 *   />
 * )
 */
export function ApprovalRequestCard({
  request,
  connection = "ready",
  error,
  onApprove,
  onReject,
  render,
}: Readonly<ApprovalRequestCardProps>): ReactNode {
  const [comment, setComment] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submissionError, setSubmissionError] = useState<unknown>()
  // An app that also passes the decision's error as `error` means the same failure.
  const loadError = error === submissionError ? undefined : error
  const decisionError =
    request.status === "pending" ? submissionError : undefined
  const state = resolveState(request, connection, loadError)
  const metadata = {
    ...presentationMetadata[state],
    ...(state === "pending" && decisionError !== undefined
      ? failedDecision
      : undefined),
  }
  const presentation: ApprovalRequestPresentation = {
    request,
    state,
    label: metadata.label,
    tone: metadata.tone,
    isActionable: metadata.actionable && !isSubmitting,
    error: loadError ?? decisionError,
  }
  if (render) return render(presentation)
  async function submit(
    action:
      ((comment: string | undefined) => void | Promise<unknown>) | undefined
  ): Promise<void> {
    if (!action) return
    setIsSubmitting(true)
    setSubmissionError(undefined)
    try {
      await action(comment.trim() || undefined)
    } catch (cause) {
      setSubmissionError(cause)
    } finally {
      setIsSubmitting(false)
    }
  }
  return (
    <section
      aria-busy={state === "reconnecting" || isSubmitting}
      aria-labelledby={`${request.id}-title`}
      data-linea-approval-request=""
      data-state={state}
      data-tone={metadata.tone}
    >
      <header>
        <h2 id={`${request.id}-title`} dir="auto">
          {showHiddenCharacters(request.display.title)}
        </h2>
        <output>{metadata.label}</output>
      </header>
      {request.display.description ? (
        <p dir="auto">{showHiddenCharacters(request.display.description)}</p>
      ) : null}
      {request.display.details ? (
        <dl>
          {Object.entries(request.display.details).map(([label, value]) => (
            <div key={label}>
              <dt dir="auto">{showHiddenCharacters(label)}</dt>
              <dd dir="auto">{showHiddenCharacters(value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {presentation.isActionable &&
      (onApprove !== undefined || onReject !== undefined) ? (
        <footer>
          <label>
            Comment{" "}
            <textarea
              value={comment}
              onChange={(event) => setComment(event.currentTarget.value)}
            />
          </label>
          {onReject ? (
            <button type="button" onClick={() => void submit(onReject)}>
              Reject
            </button>
          ) : null}
          {onApprove ? (
            <button type="button" onClick={() => void submit(onApprove)}>
              Approve
            </button>
          ) : null}
        </footer>
      ) : null}
      {errorMessage(presentation.error) ? (
        <p role="alert">{errorMessage(presentation.error)}</p>
      ) : null}
    </section>
  )
}
