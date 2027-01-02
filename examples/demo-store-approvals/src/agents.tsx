import { useApprovalRequests } from "@linealabs/sdk-react"
import type { ReactNode } from "react"

const red = "#d8232a"
const blue = "#1d4fa0"
const yellow = "#ffcc1a"
const black = "#14181c"

// Each agent flies a flag of the International Code of Signals.
const flags: Record<string, ReactNode> = {
  "Customer care": (
    <>
      <path fill={blue} d="M0 0h24v24H0z" />
      <path fill="#fff" d="M4 4h16v16H4z" />
      <path fill={red} d="M8 8h8v8H8z" />
    </>
  ),
  Stock: (
    <>
      <path fill={yellow} d="M0 0h24v24H0z" />
      <path fill={blue} d="M0 0h24v6H0zM0 18h24v6H0z" />
    </>
  ),
  Pricing: (
    <>
      <path fill={yellow} d="M0 0h24v24H0z" />
      <path fill={black} d="M12 0h12v12H12zM0 12h12v12H0z" />
    </>
  ),
  Marketing: (
    <>
      <path fill={red} d="M0 0h24v24H0z" />
      <path fill={yellow} d="M0 24L24 0v24z" />
    </>
  ),
  Accounts: (
    <>
      <path fill={blue} d="M0 0h24v24H0z" />
      <path fill="#fff" d="M7 7h10v10H7z" />
    </>
  ),
}

export function AgentFlag({ agent }: Readonly<{ agent: string }>) {
  return (
    <svg className="flag" viewBox="0 0 24 24" aria-hidden="true">
      {flags[agent] ?? <path fill="#8a97a3" d="M0 0h24v24H0z" />}
    </svg>
  )
}

/** The shop's agents, and how many requests each has waiting. */
export function Agents() {
  const { requests, connection } = useApprovalRequests()
  const isKnown = connection !== "loading" && connection !== "error"
  const waiting = requests.filter(({ status }) => status === "pending")
  return (
    <aside className="agents" aria-labelledby="agents-heading">
      <h2 id="agents-heading">Agents</h2>
      <ul>
        {Object.keys(flags).map((agent) => {
          const count = waiting.filter(
            ({ display }) => display.details?.["Agent"] === agent
          ).length
          return (
            <li key={agent} data-waiting={count > 0}>
              <AgentFlag agent={agent} />
              <span>{agent}</span>
              {isKnown ? (
                <span>
                  {count > 0 ? `${count} waiting` : "Nothing waiting"}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
