export {
  LineaEnvironmentClient,
  type IdempotencyOptions,
  type LineaEnvironmentClientOptions,
} from "./environment-client.js"
export { environmentKey, type EnvironmentKey } from "./credentials.js"
export { Linea, type LineaOptions } from "../linea.js"
/** Polling interval and deadline for `executions.wait` / `waitForExecution`. */
export type { WaitOptions } from "../wait-until-finished.js"
/** Webhook delivery as returned by `listWebhookDeliveries`. `envelope` is null
 * for an event type this SDK does not know — not protocol `WebhookDelivery`. */
export type { ReceivedWebhookDelivery } from "../events/received-webhook.js"
/** Connector audit event visible to Environment and workspace operators. */
export type { OperatorConnectorAuditEvent } from "@linealabs/protocol/resources"
/** Query for workspace connector audit listing. */
export type { WorkspaceConnectorAuditQuery } from "@linealabs/protocol/resources"

export {
  LineaConnectionAdminClient,
  type LineaConnectionAdminClientOptions,
} from "./connection-admin-client.js"
