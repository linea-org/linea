import { CopilotChat, CopilotKit } from "@copilotkit/react-core/v2"
import "@copilotkit/react-core/v2/styles.css"
import "./approval.css"
import { createRoot } from "react-dom/client"
import { LineaUser } from "@linealabs/sdk/user"
import { LineaUserProvider } from "@linealabs/sdk-react"
import { CopilotKitApprovalAction } from "@linealabs/sdk-react/copilotkit"
import { ApprovalAgent } from "./approval-agent"

const client = new LineaUser({
  environmentId: LINEA_ENVIRONMENT_ID,
  baseUrl: LINEA_API_URL,
})
// A stand-in for local runs only: in your app, point `runtimeUrl` at your Copilot runtime instead.
const agents = { default: new ApprovalAgent() }

function ExistingCopilotApplication() {
  return (
    <main
      style={{ height: "100dvh", display: "flex", flexDirection: "column" }}
    >
      <h1>Existing CopilotKit application</h1>
      <div style={{ flex: 1, minHeight: 0 }}>
        <CopilotChat />
      </div>
    </main>
  )
}

function App() {
  return (
    <CopilotKit agents__unsafe_dev_only={agents} enableInspector={false}>
      <LineaUserProvider client={client}>
        <CopilotKitApprovalAction />
        <ExistingCopilotApplication />
      </LineaUserProvider>
    </CopilotKit>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("The React root element is missing")
createRoot(root).render(<App />)
