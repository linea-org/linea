---
"@linealabs/sdk-react": patch
---

Security: `CopilotKitApprovalAction` no longer shows a user's Approval Request after they sign out or someone else signs in, when your app had already unmounted it. CopilotKit keeps drawing the last card it was given, so the card now follows the user itself. A session that only expires still keeps the card.
