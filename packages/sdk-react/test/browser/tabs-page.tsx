// One tab of an app, for `tabs.browser.ts`. Opened again, it finds the session the browser stored.
import { LineaUser } from "@linealabs/sdk/user"
import { createRoot } from "react-dom/client"
import { LineaUserProvider } from "../../src/index.js"
import { ApprovalQueue } from "../../src/ui.js"

declare global {
  interface Window {
    signIn: (code: string, state: string) => Promise<void>
    signOut: () => void
  }
}

const environmentId = new URLSearchParams(location.search).get("environment")
const root = document.getElementById("root")
if (!environmentId || !root) throw new Error("The page is not complete")
const client = new LineaUser({ environmentId, baseUrl: location.origin })

window.signIn = async (code, state) => {
  await client.session.startAuthorization({
    redirectUri: `${location.origin}/callback`,
  })
  await client.session.completeAuthorization({ code, state })
}
window.signOut = () => void client.session.revoke()

createRoot(root).render(
  <LineaUserProvider client={client}>
    <ApprovalQueue />
  </LineaUserProvider>
)
