// The names a code sample uses without declaring or importing them. See check-samples.mjs.
type Sdk = typeof import("@linealabs/sdk")
type User = typeof import("@linealabs/sdk/user")
type Webhooks = typeof import("@linealabs/sdk/webhooks")
type Hooks = typeof import("@linealabs/sdk-react")

declare const Linea: Sdk["Linea"]
declare const LineaApiError: Sdk["LineaApiError"]
declare type LineaApiError = import("@linealabs/sdk").LineaApiError
declare const LineaEnvironment: Sdk["LineaEnvironment"]
declare const environmentKey: Sdk["environmentKey"]
declare const LineaOperator: typeof import("@linealabs/sdk/server").LineaOperator
declare const LineaUser: User["LineaUser"]
declare const createFakeEnvironment: typeof import("@linealabs/sdk/testing").createFakeEnvironment
declare const verifyWebhook: Webhooks["verifyWebhook"]
declare const verifyWebhookRequest: Webhooks["verifyWebhookRequest"]
declare const signTestWebhook: Webhooks["signTestWebhook"]
declare const LineaUserProvider: Hooks["LineaUserProvider"]
declare const ApprovalRequestCard: Hooks["ApprovalRequestCard"]
declare const useApprovalRequests: Hooks["useApprovalRequests"]
declare const useConversation: Hooks["useConversation"]
declare const useDecision: Hooks["useDecision"]
declare const useExecution: Hooks["useExecution"]
declare const CopilotKit: typeof import("@copilotkit/react-core/v2").CopilotKit
declare const CopilotKitApprovalAction: typeof import("@linealabs/sdk-react/copilotkit").CopilotKitApprovalAction

declare const linea: import("@linealabs/sdk").Linea
declare const production: import("@linealabs/sdk").LineaEnvironment
declare const environment: import("@linealabs/sdk").LineaEnvironment
declare const env: import("@linealabs/sdk").LineaEnvironment
declare const operator: import("@linealabs/sdk/server").LineaOperator
declare const client: import("@linealabs/sdk/user").LineaUser
declare const lineaUser: import("@linealabs/sdk/user").LineaUser

type ReviewInput = { repository: string }
declare const id: string
declare const agentId: string
declare const conversationId: string
declare const approvalRequestId: string
declare const subject: { id: string }
declare const run: { id: string }
declare const started: { id: string }
declare const workflow: import("@linealabs/sdk").Workflow
declare const nextGraph: import("@linealabs/sdk").WorkflowGraph
declare const execution: import("@linealabs/sdk").WorkspaceExecution
declare const request: Request & import("@linealabs/sdk/user").ApprovalRequest
declare const input: import("@linealabs/sdk/webhooks").VerifyWebhookOptions &
  Parameters<
    import("@linealabs/sdk").LineaEnvironment["executions"]["start"]
  >[0]
declare const req: { headers: Record<string, string>; body: Uint8Array }
declare const eventId: string
declare const timestamp: string
declare const signature: string
declare const envelope: import("@linealabs/sdk/webhooks").WebhookEnvelope
declare function handle(envelope: unknown): Promise<void>
declare function sendToApprover(url: string, expiresAt: unknown): Promise<void>
declare function POST(request: Request): Promise<Response>
declare function ExistingCopilotApplication(): null
declare function Approvals(): null
