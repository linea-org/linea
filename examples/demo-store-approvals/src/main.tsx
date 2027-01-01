import { createRoot } from "react-dom/client"
import { DemoApp } from "linea-demo-kit"
import "linea-demo-kit/theme.css"
import "@linealabs/sdk-react/styles.css"
import "./store.css"
import { addRequest, api, endFirst } from "./demo-data"
import { ApprovalDesk } from "./approval-desk"

const root = document.getElementById("root")
if (!root) throw new Error("The React root element is missing")
createRoot(root).render(
  <DemoApp
    api={api}
    productName="Harbour Goods"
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
    <ApprovalDesk />
  </DemoApp>
)
