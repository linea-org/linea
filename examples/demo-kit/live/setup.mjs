// Saves the demo Workflows as drafts in the local Linea and writes live.local.json. Safe to run again. The README has the steps before and after it.
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import stockReports from "../../demo-store-approvals/src/stock-reports.json" with { type: "json" }
import {
  apiUrl,
  connect,
  dashboardUrl,
  findGitHubConnection,
  SetupError,
} from "./local-linea.mjs"
import { workflows } from "./workflows.mjs"

const configPath = join(import.meta.dirname, "..", "live.local.json")
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

function readEnvironmentId() {
  const id = process.env.LINEA_ENVIRONMENT_ID
  if (uuid.test(id ?? "")) return id
  throw new SetupError(
    "Set LINEA_ENVIRONMENT_ID to the ID of the development Environment you prepared in the dashboard. See examples/demo-kit/README.md."
  )
}

// Optional, for the store demo.
async function readStock(environmentId) {
  const target = process.env.LINEA_DEMO_STOCK_REPOSITORY?.toLowerCase()
  if (!target) return undefined
  const match = /^([a-z\d][a-z\d-]*)\/([a-z\d_.-]+)$/.exec(target)
  if (!match) {
    throw new SetupError(
      "Set LINEA_DEMO_STOCK_REPOSITORY to the private test repository, as owner/name."
    )
  }
  const { id: connectionId } = await findGitHubConnection(environmentId)
  const [, owner, repository] = match
  const reports = stockReports.map((report) => ({
    ...report,
    input: {
      owner,
      repository,
      title: `Stock discrepancy: ${report.product}`,
      body: `Harbour Goods demo · Sample stock\n\nListed: ${report.listed}\nIn warehouse: ${report.warehouse}`,
    },
  }))
  return { connectionId, repository: target, reports }
}

/** True when the draft is new or changed, and so has to be published by hand. */
async function saveDraft({ linea, applicationId, existing, definition }) {
  const { name, slug, graph } = definition
  if (!existing) {
    const { id } = await linea.workflows.create({
      applicationId,
      name,
      slug,
      graph,
    })
    return { id, isChanged: true }
  }
  const { id, draftGraph, publishedVersionId } = existing
  if (isDeepStrictEqual(draftGraph, graph)) {
    return { id, isChanged: !publishedVersionId }
  }
  await linea.workflows.replaceDraft(id, graph)
  return { id, isChanged: true }
}

async function main() {
  const environmentId = readEnvironmentId()
  const model = process.env.LINEA_DEMO_MODEL || null
  const { linea, applicationId } = await connect()
  const stock = await readStock(environmentId)
  const all = await linea.workflows.list()
  const workflowIds = {}
  const toPublish = []
  for (const [key, definition] of Object.entries(workflows(model, stock))) {
    const existing = all.find(
      (workflow) =>
        workflow.applicationId === applicationId &&
        workflow.slug === definition.slug
    )
    const { id, isChanged } = await saveDraft({
      linea,
      applicationId,
      existing,
      definition,
    })
    workflowIds[key] = id
    if (isChanged) toPublish.push(definition.name)
  }
  const config = {
    apiUrl,
    dashboardUrl,
    environmentId,
    workflowIds,
    model,
    ...(stock && { stock }),
  }
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`)
  if (toPublish.length === 0) {
    console.log("The Workflows have not changed since the last setup.")
    return
  }
  console.log(
    `Saved as drafts. Publish each one and let users start it, in ${dashboardUrl}:`
  )
  for (const name of toPublish) console.log(`  ${name}`)
}

try {
  await main()
} catch (error) {
  if (!(error instanceof SetupError)) throw error
  console.error(error.message)
  process.exitCode = 1
}
