import type { ApprovalCardPartProps } from "@linealabs/sdk-react/ui"
import { visibleText } from "linea-demo-kit"

/** The details of a request, with both flights side by side. Every detail is shown, also one this page has never seen. */
export function FlightChange({
  request,
}: Readonly<Pick<ApprovalCardPartProps, "request">>) {
  const details = Object.entries(request.display.details ?? {})
  if (details.length === 0) return null
  return (
    <dl className="change">
      {details.map(([label, value]) => {
        const [time, route] = visibleText(value).split(/, (.*)/s)
        const isFlight = route !== undefined && /^(From|To)$/.test(label)
        return (
          <div key={label} data-flight={isFlight ? label : undefined}>
            <dt dir="auto">{visibleText(label)}</dt>
            <dd dir="auto">
              <b>{isFlight ? time : visibleText(value)}</b>
              {isFlight ? <span>{route}</span> : null}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
