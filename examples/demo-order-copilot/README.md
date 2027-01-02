# Order copilot demo

Dockett, a made-up order assistant in a CopilotKit chat. Ask for an order, choose what to
refund, and approve it in the chat.

## Run it

```sh
pnpm install
pnpm --filter linea-demo-order-copilot start
```

Open http://localhost:4113. Set `PORT` to use another port.

## What it uses

- `useRenderToolResult` from `@linealabs/sdk-react/copilotkit`, to draw the
  agent's `show_order` result as the order card in `src/order-card.tsx`
- `CopilotKitApprovalCard`, for the approval
- `useApprovalRequests` and `useExecution` on the page next to the chat, which
  follow the same request and run

## Try

- **Maya's order**, untick an item, refund, then approve: the order goes from Needs
  approval to the amount refunded.
- **Fail next answer** before you approve, then **Try again**.
- As Nadia, type something, then **Switch to Sam**, or turn on **Slow** and **Sign
  out**: everything of hers is gone at once. **End session** and sign in as Nadia
  again: it is still there.
  CopilotKit keeps its own messages, so `SupportDesk` starts the chat again.
- **An order we do not have**: the tool's answer is not an order, and the chat says so.

The agent in `src/order-agent.ts` streams fixed answers and has no model. In your
app, point CopilotKit's `runtimeUrl` at your Copilot runtime.

## On a real Linea

`pnpm --filter linea-demo-order-copilot start:live`, after the
[setup](../demo-kit/README.md#run-the-demos-on-a-local-linea). A refund then starts a real
run, and your team decides it in the Linea dashboard, not in the chat. The orders and the
agent stay scripted, and no money moves. The API has no list of a person's runs, so this
browser remembers which run belongs to which order.

## Fonts and pictures

Chivo and Chivo Mono, under the SIL Open Font License, in `src/fonts` with their licenses. The products were drawn for the demos, in [`demo-kit`](../demo-kit).
Nothing is loaded from another site.
