import "@copilotkit/react-core/v2/styles.css"
import { createRoot } from "react-dom/client"
import { DemoApp, live, LiveApp } from "linea-demo-kit"
import "linea-demo-kit/theme.css"
import "@linealabs/sdk-react/styles.css"
import "./support.css"
import { Brand } from "./brand"
import { api, demoRefunds } from "./demo-data"
import { liveRefunds } from "./refunds"
import { SupportDesk } from "./support-desk"

const root = document.getElementById("root")
if (!root) throw new Error("The React root element is missing")
createRoot(root).render(
  live ? (
    <LiveApp
      config={live}
      brand={<Brand />}
      note="Refunds are real runs, and your team decides them in Linea: an end user can decide only actions in a connected account. The orders and the chat are scripted, and no money moves."
    >
      <SupportDesk refundsFor={liveRefunds(live)} />
    </LiveApp>
  ) : (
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
      <SupportDesk refundsFor={() => demoRefunds} />
    </DemoApp>
  )
)
