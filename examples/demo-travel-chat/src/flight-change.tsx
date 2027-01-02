import type { ApprovalCardPartProps } from "@linealabs/sdk-react/ui"

/** The details of a request, with both flights side by side. Every detail is shown, also one this page has never seen. */
export function FlightChange({
  display,
}: Readonly<Pick<ApprovalCardPartProps, "display">>) {
  const { details } = display
  if (details.length === 0) return null
  return (
    <dl className="change">
      {details.map(({ key, label, value }) => {
        const [time, route] = value.split(/, (.*)/s)
        const isFlight = route !== undefined && /^(From|To)$/.test(key)
        return (
          <div key={key} data-flight={isFlight ? key : undefined}>
            <dt dir="auto">{label}</dt>
            <dd dir="auto">
              <b>{isFlight ? time : value}</b>
              {isFlight ? <span>{route}</span> : null}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
