import "@copilotkit/react-core/v2/styles.css"
import { createRoot } from "react-dom/client"
import { DemoApp } from "linea-demo-kit"
import "linea-demo-kit/theme.css"
import "@linealabs/sdk-react/styles.css"
import "./support.css"
import { Brand } from "./brand"
import { api } from "./demo-data"
import { SupportDesk } from "./support-desk"

const root = document.getElementById("root")
if (!root) throw new Error("The React root element is missing")
createRoot(root).render(
  <DemoApp
    api={api}
    brand={<Brand />}
    availableModes={["normal", "offline"]}
    actions={[
      {
        label: "Fail next answer",
        run: () =>
          api.failNext({
            method: "POST",
            pathname: /\/decisions$/,
            code: "internal_error",
          }),
      },
    ]}
  >
    <SupportDesk />
  </DemoApp>
)
