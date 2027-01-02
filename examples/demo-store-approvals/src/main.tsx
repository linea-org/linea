import { useState } from "react"
import { createRoot } from "react-dom/client"
import { DemoApp, live, LiveApp } from "linea-demo-kit"
import "linea-demo-kit/theme.css"
import "@linealabs/sdk-react/styles.css"
import "./store.css"
import { addRequest, api, endFirst } from "./demo-data"
import { ApprovalDesk } from "./approval-desk"
import { Brand } from "./brand"
import { askedFor, LookSwitch } from "./looks"
import { ConnectGitHub, StockReports } from "./stock-reports"

function StoreDemo() {
  const [look, setLook] = useState(askedFor)
  const controls = <LookSwitch look={look} onChange={setLook} />
  if (live) {
    return (
      <LiveApp
        config={live}
        brand={<Brand />}
        controls={controls}
        showTeamLink={false}
        note="The stock counts are made up. A report starts a real run with fixed steps, and no AI takes part. Only a reviewer your admin chose can decide it here. Approve opens a real GitHub issue, and reject opens nothing."
      >
        <ApprovalDesk look={look} live>
          {live.stock && live.workflowIds.stock ? (
            <StockReports
              stock={live.stock}
              workflowId={live.workflowIds.stock}
            />
          ) : (
            <ConnectGitHub dashboardUrl={live.dashboardUrl} />
          )}
        </ApprovalDesk>
      </LiveApp>
    )
  }
  return (
    <DemoApp
      api={api}
      brand={<Brand />}
      controls={controls}
      actions={[
        { label: "New request", run: addRequest },
        {
          label: "Fail next answer",
          run: () =>
            api.failNext({
              method: "POST",
              pathname: /\/decisions$/,
              code: "internal_error",
            }),
        },
        { label: "Expire one", run: () => endFirst("expire") },
        { label: "Approve on timeout", run: () => endFirst("approve") },
        { label: "Cancel one", run: () => endFirst("cancel") },
      ]}
    >
      <ApprovalDesk look={look} />
    </DemoApp>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("The React root element is missing")
createRoot(root).render(<StoreDemo />)
