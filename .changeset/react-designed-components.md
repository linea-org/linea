---
"@linealabs/sdk-react": minor
---

- Designed components in a new `@linealabs/sdk-react/ui` entry: `ApprovalCard`, `ApprovalQueue`, `ConversationView` and `RunStatus`, with an optional stylesheet, `@linealabs/sdk-react/styles.css`, in light and dark. Change them with theme values, class names, labels, your own parts, or only the `useApprovalCard` hook.
- In the designed components, a request never takes the place of another by itself, so a press meant for one cannot answer the next.
- `useConversation` shows a message once, and keeps it, when a refresh overlaps the call that sends it. Its `sendMessage` takes an `idempotencyKey`, so a message can be sent again without being stored twice.
- `useConversations` lists the End-User's Conversations, a page at a time.
- `CopilotKitApprovalCard` shows the designed card in a CopilotKit chat, and `useRenderToolResult` draws the checked result of your agent's own tool.
- All of these clear what they show and keep, typed text included, when the user signs out or someone else signs in on the same `LineaUser`.
- `useExecution` follows the run again when the same user signs in after their session ended. It used to stop for good.
- The CommonJS entries share one React context, so `LineaUserProvider` from the main entry also works for components from the others.
