"use client"

import type { Execution } from "@linealabs/sdk/user"
import { useEffect, useRef, type ReactNode } from "react"
import { showHiddenCharacters } from "../components/show-hidden-characters.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import { useExecution } from "../index.js"
import { className } from "./class-name.js"
import { formatElapsed, useNow } from "./time.js"

/** Every word {@link RunStatus} shows. Pass some of them as `labels` to reword or translate it. */
export type RunStatusLabels = Record<
  Execution["status"] | "loading" | "unavailable",
  string
>

const defaultLabels: RunStatusLabels = {
  loading: "Checking",
  queued: "Starting",
  running: "Running",
  paused: "Waiting for approval",
  succeeded: "Finished",
  failed: "Failed",
  cancelled: "Stopped",
  unavailable: "Progress is unavailable",
}

/** Your class names for the parts of {@link RunStatus}, added to the built-in ones. */
export type RunStatusClassNames = Partial<
  Record<"root" | "status" | "title" | "time" | "error", string>
>

/** The run to follow. The API has no name for a run, so pass a `title` if you have one. */
export type RunStatusProps = {
  executionId: string
  title?: ReactNode
  /** Called once when the run has succeeded, failed or been cancelled, also if it had before you showed it. `completedAt` says when. */
  onFinish?: (execution: Execution) => void
  onError?: (error: unknown) => void
  classNames?: RunStatusClassNames
  labels?: Partial<RunStatusLabels>
}

function Elapsed({
  execution,
  name,
}: Readonly<{ execution: Execution; name: string }>): ReactNode {
  const now = useNow(1_000, execution.completedAt === null)
  if (!execution.startedAt) return null
  const end = execution.completedAt ? Date.parse(execution.completedAt) : now
  return (
    <span className={name} role="timer" aria-live="off">
      {formatElapsed(end - Date.parse(execution.startedAt))}
    </span>
  )
}

/**
 * One line that follows a run: its status and how long it has taken. The API reports no steps or progress, so neither does this.
 *
 * @example
 * import { RunStatus } from "@linealabs/sdk-react/ui"
 *
 * export function Refund({ executionId }: { executionId: string }) {
 *   return <RunStatus executionId={executionId} title="Refund" />
 * }
 */
export function RunStatus(props: Readonly<RunStatusProps>): ReactNode {
  const { onFinish } = props
  return (
    <FollowedRun
      {...props}
      onFinish={onFinish && ((execution) => onFinish(execution))}
    />
  )
}

type FollowedRunProps = Readonly<
  Omit<RunStatusProps, "onFinish"> & {
    /** `wasSeenRunning` is false for a run that had ended before it was first read. */
    onFinish?: (execution: Execution, wasSeenRunning: boolean) => void
  }
>

/** {@link RunStatus}, which also says whether it saw the run end. */
export function FollowedRun(props: FollowedRunProps): ReactNode {
  // Another run or user starts without the last one's status.
  const key = `${useUserScope().key}/${props.executionId}`
  return <Run key={key} {...props} />
}

function Run({
  executionId,
  title,
  onFinish,
  onError,
  classNames = {},
  labels,
}: FollowedRunProps): ReactNode {
  const { execution, error } = useExecution(executionId)
  const text = { ...defaultLabels, ...labels }
  const finished = useRef(onFinish)
  const failed = useRef(onError)
  useEffect(() => {
    finished.current = onFinish
    failed.current = onError
  })
  const wasSeenRunning = useRef(false)
  const isReported = useRef(false)
  useEffect(() => {
    if (!execution || isReported.current) return
    if (!execution.completedAt) {
      wasSeenRunning.current = true
      return
    }
    isReported.current = true
    finished.current?.(execution, wasSeenRunning.current)
  }, [execution])
  useEffect(() => {
    if (error !== undefined) failed.current?.(error)
  }, [error])
  const status =
    execution?.status ?? (error === undefined ? "loading" : "unavailable")
  return (
    <div
      className={className("linea linea-run", classNames.root)}
      data-status={status}
    >
      <p>
        <i aria-hidden="true" />
        <output className={className("linea-run-status", classNames.status)}>
          {text[status]}
        </output>{" "}
        {title ? (
          <span className={className("linea-run-title", classNames.title)}>
            {title}{" "}
          </span>
        ) : null}
        {execution ? (
          <Elapsed
            execution={execution}
            name={className("linea-run-time", classNames.time)}
          />
        ) : null}
      </p>
      {execution?.status === "failed" && execution.error ? (
        <p
          className={className("linea-run-error", classNames.error)}
          dir="auto"
        >
          {showHiddenCharacters(execution.error.message)}
        </p>
      ) : null}
    </div>
  )
}
