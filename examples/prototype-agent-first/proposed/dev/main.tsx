// The demo's frame around the developer's page: the bar on top is not part of the proposal.
import { useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import "linea-demo-kit/theme.css"
import "@linealabs/sdk-react/styles.css"
import ChatPage from "../../app/chat-page.tsx"
import TeamPage from "../../app/team-page.tsx"

const refreshMs = 1_000
const isTeam = location.pathname === "/team"
document.title = isTeam ? "Juniper approvals" : "Juniper support"

function openTab(path: string): void {
  window.open(path, "_blank", "noopener")
}

function DemoBar() {
  const [losesNextResult, setLosesNextResult] = useState(false)
  const [isDark, setIsDark] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches
  )
  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark)
  }, [isDark])
  const generation = useRef<string>(undefined)
  useEffect(() => {
    const read = async () => {
      // The server may be restarting. The next read says.
      const response = await fetch("/demo/state").catch(() => undefined)
      if (!response?.ok) return
      const state = (await response.json()) as {
        generation: string
        losesNextResult: boolean
      }
      generation.current ??= state.generation
      if (generation.current !== state.generation) location.reload()
      setLosesNextResult(state.losesNextResult)
    }
    void read()
    const timer = setInterval(() => void read(), refreshMs)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="demo-bar" role="toolbar" aria-label="Demo controls">
      <strong>Scripted model, no AI</strong>
      <span>
        {isTeam
          ? "Demo person: Sam, on the team"
          : "Demo person: Nadia, chatting"}
      </span>
      <div className="demo-modes">
        <button
          type="button"
          aria-pressed={losesNextResult}
          onClick={() => {
            setLosesNextResult(!losesNextResult)
            void fetch("/demo/lose-next-result", { method: "POST" })
          }}
        >
          Lose next approved result
        </button>
      </div>
      <button type="button" onClick={() => openTab(isTeam ? "/" : "/team")}>
        {isTeam ? "Open chat" : "Open team page"}
      </button>
      <button type="button" onClick={() => openTab("/demo/orders")}>
        Order data
      </button>
      <button
        type="button"
        onClick={() => {
          // Other open pages see the new generation and reload too.
          void fetch("/demo/reset", { method: "POST" }).then(() =>
            location.reload()
          )
        }}
      >
        Reset
      </button>
      <button
        type="button"
        aria-pressed={isDark}
        onClick={() => setIsDark(!isDark)}
      >
        Dark
      </button>
    </div>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("The React root element is missing")
createRoot(root).render(
  <div className="demo-frame">
    <DemoBar />
    <div className="demo-content">{isTeam ? <TeamPage /> : <ChatPage />}</div>
  </div>
)
