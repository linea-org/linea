import { createRoot } from "react-dom/client"
import { LineaUser } from "@linealabs/sdk/user"
import {
  ApprovalRequestCard,
  LineaUserProvider,
  useApprovalRequests,
  useDecision,
} from "@linealabs/sdk-react"

const client = new LineaUser({
  environmentId: LINEA_ENVIRONMENT_ID,
  baseUrl: LINEA_API_URL || undefined,
})

function Approvals() {
  const approvals = useApprovalRequests()
  const decision = useDecision()
  const connection = approvals.connection
  if (connection === "loading") return <p>Loading approvals</p>
  if (approvals.error) return <p>Approvals are unavailable</p>
  if (approvals.pending.length === 0) return <p>No pending approvals</p>
  return approvals.pending.map((request) => (
    <ApprovalRequestCard
      key={request.id}
      request={request}
      connection={connection}
      error={decision.error}
      onApprove={(comment) =>
        decision.decide(request.id, { decision: "approved", comment })
      }
      onReject={(comment) =>
        decision.decide(request.id, { decision: "rejected", comment })
      }
    />
  ))
}

function App() {
  return (
    <LineaUserProvider client={client}>
      <main>
        <h1>Linea approvals</h1>
        <Approvals />
      </main>
    </LineaUserProvider>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("The React root element is missing")
createRoot(root).render(<App />)
