export type StockConnection = {
  connectionId: string
  owner: string
  repository: string
}

/** A real Linea to run on, written by `live/setup.mjs`. Nothing in it is secret. */
export type LiveConfig = {
  apiUrl: string
  environmentId: string
  /** Where the team answers approvals. */
  dashboardUrl: string
  workflowIds: { refund: string; travel: string; stock?: string }
  stock?: StockConnection
}

// Set by dev-server.mjs: the choice is made when the app starts, and the page never changes it.
declare global {
  var LINEA_LIVE: LiveConfig | null | undefined
}

/** Null on demo data, also for a build that does not set it. */
export const live = globalThis.LINEA_LIVE ?? null
