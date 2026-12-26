---
"@linealabs/sdk-react": patch
---

`ApprovalRequestCard`, and the CopilotKit adapter's default card, now show control, bidirectional and invisible formatting characters in an Approval Request as codes such as `[U+202E]`. Arabic and Hebrew text and joined emoji read as before. A custom `render` still receives the request unchanged.
