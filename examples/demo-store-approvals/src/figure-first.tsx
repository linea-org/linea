import type { ApprovalCardPartProps } from "@linealabs/sdk-react/ui"
import { visibleText } from "linea-demo-kit"

// The detail to weigh, in the order to look for it.
const figures = ["Amount", "Total", "Cost", "Recipients"]

type Detail = [label: string, value: string]

/** What a price was and would be, or else the one figure that matters most. */
function findLarge(details: Detail[]): Detail[] {
  const before = details.find(([label]) => label.startsWith("Current "))
  const after = details.find(([label]) => label.startsWith("New "))
  if (before && after) return [before, after]
  const figure = figures
    .map((name) => details.find(([label]) => label === name))
    .find(Boolean)
  return figure ? [figure] : []
}

/** The details with the figure to decide on first and large. Every detail is shown, whatever the agent sends. */
export function FigureFirst({
  request,
  classNames,
}: Readonly<Pick<ApprovalCardPartProps, "request" | "classNames">>) {
  const details = Object.entries(request.display.details ?? {})
  if (details.length === 0) return null
  const large = findLarge(details)
  const rest = details.filter((detail) => !large.includes(detail))
  const rows = (shown: Detail[]) =>
    shown.map(([label, value]) => (
      <div key={label}>
        <dt dir="auto">{visibleText(label)}</dt>
        <dd dir="auto">{visibleText(value)}</dd>
      </div>
    ))
  return (
    <div className={classNames.details}>
      {large.length > 0 ? <dl className="figures">{rows(large)}</dl> : null}
      {rest.length > 0 ? <dl className="facts">{rows(rest)}</dl> : null}
    </div>
  )
}
