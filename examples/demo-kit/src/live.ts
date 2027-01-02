export type StockReport = {
  id: string
  product: string
  listed: number
  warehouse: number
  input: { owner: string; repository: string; title: string; body: string }
}

export type StockConnection = {
  connectionId: string
  repository: string
  reports: StockReport[]
}

/** A real Linea to run on, written by `live/setup.mjs`. Nothing in it is secret. */
export type LiveConfig = {
  apiUrl: string
  environmentId: string
  /** Where the team answers approvals. */
  dashboardUrl: string
  workflowIds: { refund: string; travel: string; stock?: string }
  stock?: StockConnection
  /** What writes the travel assistant's answers. Null: they are fixed. */
  model: string | null
}

// Set by dev-server.mjs: the choice is made when the app starts, and the page never changes it.
declare const LINEA_LIVE: LiveConfig | null | undefined

/** Null on demo data, also for a build that does not set it. */
export const live = typeof LINEA_LIVE === "undefined" ? null : LINEA_LIVE
