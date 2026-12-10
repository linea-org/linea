import { LineaUser } from "@linealabs/sdk/user"

const client = new LineaUser({
  environmentId: LINEA_ENVIRONMENT_ID,
  baseUrl: LINEA_API_URL || undefined,
})

function button(label: string, action: () => Promise<void>): HTMLButtonElement {
  const element = document.createElement("button")
  element.textContent = label
  element.addEventListener("click", () => void action())
  return element
}

async function authorize(): Promise<void> {
  const authorization = await client.session.startAuthorization({
    redirectUri: location.href.split("?")[0],
  })
  location.assign(authorization.authorizationUrl)
}

async function connectGithub(): Promise<void> {
  const popup = window.open("about:blank", "_blank")
  if (!popup) throw new Error("Allow popups to connect an account")
  try {
    const authorization = await client.connections.startAuthorization({
      provider: "github",
      returnUri: location.href.split("?")[0],
    })
    await client.connections.openAuthorization(authorization, popup)
  } catch (error) {
    popup.close()
    throw error
  }
}

async function completeAuthorization(): Promise<void> {
  const callback = new URL(location.href)
  const code = callback.searchParams.get("code")
  const state = callback.searchParams.get("state")
  if (!code || !state) return
  await client.session.completeAuthorization({ code, state })
  history.replaceState({}, "", callback.pathname)
}

function displayText(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")
}

async function renderApprovals(container: HTMLElement): Promise<void> {
  const approvals = await client.approvalRequests.list()
  container.replaceChildren()
  for (const approval of approvals.data) {
    const item = document.createElement("article")
    const title = document.createElement("h2")
    title.textContent = displayText(approval.display.title)
    item.append(title)
    if (approval.display.description) {
      const description = document.createElement("p")
      description.textContent = displayText(approval.display.description)
      item.append(description)
    }
    for (const [label, value] of Object.entries(
      approval.display.details ?? {}
    )) {
      const detail = document.createElement("p")
      detail.textContent = `${displayText(label)}: ${displayText(value)}`
      detail.style.whiteSpace = "pre-wrap"
      item.append(detail)
    }
    item.append(
      button("Approve", async () => {
        await client.approvalRequests.decide(approval.id, {
          decision: "approved",
        })
        await renderApprovals(container)
      }),
      button("Reject", async () => {
        await client.approvalRequests.decide(approval.id, {
          decision: "rejected",
        })
        await renderApprovals(container)
      })
    )
    container.append(item)
  }
}

async function main(): Promise<void> {
  await completeAuthorization()
  const root = document.getElementById("app")
  if (!root) throw new Error("The app root element is missing")
  const approvals = document.createElement("section")
  root.append(
    button("Sign in", authorize),
    button("Connect GitHub", connectGithub),
    button("Refresh approvals", () => renderApprovals(approvals)),
    approvals
  )
  if (await client.session.get()) await renderApprovals(approvals)
}

await main()
