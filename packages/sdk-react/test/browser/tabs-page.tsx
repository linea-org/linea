// One tab of an app, for `tabs.browser.ts`. Opened again, it finds the session the browser stored.
import { LineaUser } from "@linealabs/sdk/user"
import { createRoot } from "react-dom/client"
import { LineaUserProvider } from "../../src/index.js"
import { ApprovalQueue } from "../../src/ui.js"

declare global {
  interface Window {
    signIn: (code: string, state: string) => Promise<void>
    signOut: () => void
    refresh: () => Promise<string>
    /** Calls the API again and again, at random moments, and gives the errors it got. */
    keepCalling: () => Promise<void>
    callErrors: string[]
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
window.refresh = async () => (await client.session.refresh()).externalSubjectId
window.callErrors = []
window.keepCalling = async () => {
  while (true) {
    await new Promise((done) => setTimeout(done, Math.random() * 40))
    await client.approvalRequests
      .list()
      .catch((error: unknown) => window.callErrors.push(String(error)))
  }
}
window.signOut = () => void client.session.revoke()

createRoot(root).render(
  <LineaUserProvider client={client}>
    <ApprovalQueue />
  </LineaUserProvider>
)
