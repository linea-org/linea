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
    /** Calls the API and refreshes again and again, at random moments. */
    startWork: () => void
    /** Waits for the work under way, and gives the errors there were. */
    stopWork: () => Promise<string[]>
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
let isWorking = false
let work: Promise<unknown> = Promise.resolve()
const errors: string[] = []
async function repeat(
  longestPauseMs: number,
  task: () => Promise<unknown>
): Promise<void> {
  while (isWorking) {
    await new Promise((done) =>
      setTimeout(done, Math.random() * longestPauseMs)
    )
    await task().catch((error: unknown) => errors.push(String(error)))
  }
}
window.startWork = () => {
  isWorking = true
  work = Promise.all([
    repeat(40, () => client.approvalRequests.list()),
    repeat(150, () => client.session.refresh()),
  ])
}
window.stopWork = async () => {
  isWorking = false
  await work
  return errors
}
window.signOut = () => void client.session.revoke()

createRoot(root).render(
  <LineaUserProvider client={client}>
    <ApprovalQueue />
  </LineaUserProvider>
)
