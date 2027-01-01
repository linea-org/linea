---
"@linealabs/sdk-react": patch
---

- `ApprovalRequestCard` and `CopilotKitApprovalAction` let the user retry a failed decision. The card stays `pending` and actionable with the label "Decision failed" and the cause in `error`; before, its `state` became `error` and its buttons disappeared. A custom `render` that looked for `state === "error"` to show a failed decision should check `error` instead.
- `useConversation` returns Messages in order when there are more than 100.
- `useExecution` reports `running` and `paused`. The API has no event for them, so the hook now polls while its event stream is open too, on the same 2 to 16 second schedule.
- `useApprovalRequests` opens its event stream again after a failure, such as a session that ended before the user signed in again.
- `useApprovalRequests` keeps polling and stays `ready` when the session has no event stream to spare, instead of moving to `error`.
