// PROPOSED, not part of the Linea SDK: the page where the team answers, built from the designed ApprovalQueue.
import { LineaUserProvider } from "@linealabs/sdk-react"
import { ApprovalQueue } from "@linealabs/sdk-react/ui"
import { useEffect, useState, type ReactNode } from "react"
import { isSignedOut, signIn, teamClient } from "./session.ts"
import "./chat.css"

/** Every request that waits for the team. */
export function LineaApprovals(): ReactNode {
  const [client] = useState(teamClient)
  const [isReady, setIsReady] = useState(false)
  const [problem, setProblem] = useState<string>()
  useEffect(() => {
    const open = async () => {
      if (!(await client.session.get())) await signIn(client)
      setIsReady(true)
    }
    open().catch((cause: unknown) => setProblem(String(cause)))
  }, [client])

  if (!isReady) {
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
      <div className="linea-approvals">
        <ApprovalQueue
          labels={{
            pending: "Waiting for the team",
            empty: "Nothing is waiting for the team",
          }}
          onError={(cause) => {
            // The queue shows its own errors.
            if (isSignedOut(cause)) void signIn(client)
          }}
        />
      </div>
    </LineaUserProvider>
  )
}
