import { createRoot } from "react-dom/client"
import { DemoApp, live, LiveApp } from "linea-demo-kit"
import "linea-demo-kit/theme.css"
import "@linealabs/sdk-react/styles.css"
import "./travel.css"
import { api, demoTravel } from "./demo-data"
import { Brand } from "./brand"
import { liveNote, liveTravel } from "./live-travel"
import { TravelAssistant } from "./travel-assistant"

const root = document.getElementById("root")
if (!root) throw new Error("The React root element is missing")
createRoot(root).render(
  live ? (
    <LiveApp config={live} brand={<Brand />} note={liveNote(live)}>
      <TravelAssistant service={liveTravel(live)} />
    </LiveApp>
  ) : (
    <DemoApp
      api={api}
      brand={<Brand />}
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
      <TravelAssistant service={demoTravel} />
    </DemoApp>
  )
)
