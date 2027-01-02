import { useExecution, useLineaUser } from "@linealabs/sdk-react"
import { usePerson, useSignInAgain, type StockConnection } from "linea-demo-kit"
import { useEffect, useState } from "react"

// Made up.
const reports = [
  { id: "oak-shelf", product: "Oak wall shelf", listed: 3, warehouse: 0 },
  {
    id: "linen-cover",
    product: "Linen cushion cover",
    listed: 12,
    warehouse: 4,
  },
]

type StockResult = { status?: string; htmlUrl?: string }

function IssueStatus({
  id,
  repository,
  onReset,
}: Readonly<{ id: string; repository: string; onReset: () => void }>) {
  const { execution, error } = useExecution(id)
  const onError = useSignInAgain()
  useEffect(() => onError(error), [error, onError])

  if (error) return <output>Report status is unavailable</output>
  if (execution?.status === "paused")
    return <output>Waiting for approval</output>
  const over = (text: string) => (
    <div className="report-over">
      <output>{text}</output>
      <button type="button" className="button" onClick={onReset}>
        Start again
      </button>
    </div>
  )
  if (execution?.status === "cancelled") return over("Report cancelled")
  if (execution?.status === "failed") {
    const reason = execution.error?.message
    return over(reason ? `Report failed: ${reason}` : "Report failed")
  }
  if (execution?.status !== "succeeded") return <output>Checking report</output>

  const result = execution.output as StockResult | null
  if (result?.status === "rejected") return over("Rejected, nothing opened")
  if (result?.status === "unknown")
    return <output>Check GitHub for the result</output>
  const prefix = `https://github.com/${repository}/issues/`
  if (result?.htmlUrl?.toLowerCase().startsWith(prefix)) {
    return (
      <a href={result.htmlUrl} target="_blank" rel="noreferrer">
        View the GitHub issue
      </a>
    )
  }
  return <output>Issue link unavailable</output>
}

function ReportRow({
  report,
  stock: { connectionId, owner, repository },
  workflowId,
}: Readonly<{
  report: (typeof reports)[number]
  stock: StockConnection
  workflowId: string
}>) {
  const client = useLineaUser()
  const person = usePerson()
  const onError = useSignInAgain()
  const key = `linea-demo-stock/${workflowId}/${person.id}/${report.id}`
  const [executionId, setExecutionId] = useState(() =>
    localStorage.getItem(key)
  )
  const [isSending, setIsSending] = useState(false)
  const [failed, setFailed] = useState(false)

  function reset() {
    localStorage.removeItem(key)
    setExecutionId(null)
  }

  async function reportIssue() {
    setIsSending(true)
    setFailed(false)
    try {
      const { id } = await client.executions.start({
        workflowId,
        input: {
          connectionId,
          input: {
            owner,
            repository,
            title: `Stock discrepancy: ${report.product}`,
            body: `Harbour Goods demo · Sample stock\n\nListed: ${report.listed}\nIn warehouse: ${report.warehouse}`,
          },
        },
      })
      setExecutionId(id)
      localStorage.setItem(key, id)
    } catch (error) {
      onError(error)
      setFailed(true)
    } finally {
      setIsSending(false)
    }
  }

  return (
    <li>
      <div>
        <strong>{report.product}</strong>
        <p>
          {report.listed} listed · {report.warehouse} in warehouse
        </p>
      </div>
      {executionId ? (
        <IssueStatus
          id={executionId}
          repository={`${owner}/${repository}`}
          onReset={reset}
        />
      ) : (
        <div>
          <button
            type="button"
            className="button"
            disabled={isSending}
            aria-label={`Report ${report.product}`}
            onClick={() => void reportIssue()}
          >
            {isSending ? "Reporting" : "Report it"}
          </button>
          {failed ? <p role="alert">The report could not be started.</p> : null}
        </div>
      )}
    </li>
  )
}

export function StockReports({
  stock,
  workflowId,
}: Readonly<{ stock: StockConnection; workflowId: string }>) {
  const person = usePerson()
  if (!person.id) return null
  return (
    <section className="stock-reports" aria-labelledby="stock-heading">
      <h2 id="stock-heading">Stock reports</h2>
      <p>
        Approved reports open an issue in {stock.owner}/{stock.repository}.
      </p>
      <ul>
        {reports.map((report) => (
          <ReportRow
            key={`${person.id}/${report.id}`}
            stock={stock}
            report={report}
            workflowId={workflowId}
          />
        ))}
      </ul>
    </section>
  )
}

/** Shown until the setup knows a GitHub Connection. An admin needs the Subject ID to assign the reviewer. */
export function ConnectGitHub({
  dashboardUrl,
}: Readonly<{ dashboardUrl: string }>) {
  const person = usePerson()
  return (
    <section className="stock-reports">
      <h2>Stock reports</h2>
      <p>Connect the private test repository to enable reporting.</p>
      {person.id ? (
        <p>
          Your Subject ID: <code>{person.id}</code>
        </p>
      ) : null}
      <a href={dashboardUrl} target="_blank" rel="noreferrer">
        Open the Linea dashboard
      </a>
    </section>
  )
}
