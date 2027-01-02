import type { ApprovalCardPartProps } from "@linealabs/sdk-react/ui"

// The detail to weigh, in the order to look for it.
const figures = ["Amount", "Total", "Cost", "Recipients"]

type Detail = ApprovalCardPartProps["display"]["details"][number]

/** What a price was and would be, or else the one figure that matters most. */
function findLarge(details: Detail[]): Detail[] {
  const before = details.find(({ key }) => key.startsWith("Current "))
  const after = details.find(({ key }) => key.startsWith("New "))
  if (before && after) return [before, after]
  const figure = figures
    .map((name) => details.find(({ key }) => key === name))
    .find(Boolean)
  return figure ? [figure] : []
}

/** The details with the figure to decide on first and large. Every detail is shown, whatever the agent sends. */
export function FigureFirst({
  display,
  classNames,
}: Readonly<Pick<ApprovalCardPartProps, "display" | "classNames">>) {
  const { details } = display
  if (details.length === 0) return null
  const large = findLarge(details)
  const rest = details.filter((detail) => !large.includes(detail))
  const rows = (shown: Detail[]) =>
    shown.map(({ key, label, value }) => (
      <div key={key}>
        <dt dir="auto">{label}</dt>
        <dd dir="auto">{value}</dd>
      </div>
    ))
  return (
    <div className={classNames.details}>
      {large.length > 0 ? <dl className="figures">{rows(large)}</dl> : null}
      {rest.length > 0 ? <dl className="facts">{rows(rest)}</dl> : null}
    </div>
  )
}
