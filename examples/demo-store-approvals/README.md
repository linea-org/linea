# Store approvals demo

Harbour Goods, a made-up shop whose agents ask the owner before they refund,
reorder, reprice or email anyone.

## Run it

```sh
pnpm install
pnpm --filter linea-demo-store-approvals start
```

Open http://localhost:4112. Set `PORT` to use another port.

## What it uses

`ApprovalQueue` from `@linealabs/sdk-react/ui`, and each way to change it. Choose a look in the grey bar:

| Look         | Changed with                                                      |
| ------------ | ----------------------------------------------------------------- |
| **Finished** | The theme, classes and parts below, together                      |
| **Default**  | Nothing                                                           |
| **Theme**    | `--linea-*` values in `src/store.css`                             |
| **Classes**  | `classNames`, for the store's own buttons                         |
| **Parts**    | `components` and `labels`, for the figure first and then the rest |
| **Hooks**    | Only `useApprovalRequests`, `useDecision` and `useApprovalCard`   |

The Hooks look spreads `approveButtonProps` and `rejectButtonProps` on its buttons, so it ignores a press
just after they appeared or moved, as the SDK's own cards do. It draws `display`, in which hidden characters show.

In every look, the title of an open request stays in sight while the page scrolls, and a line says when part of it
is out of view. The SDK's own cards do this. The Hooks look draws its own, so it does it in `src/scroll-note.ts`.

## Try

- Wait 8 seconds: a fifth request arrives over the event stream.
- **Fail next answer**, then approve, then **Try again**, in any look.
- **Expire one**, **Approve on timeout** and **Cancel one** show the other ways a
  request can end.
- **Offline**, then **Normal**, to watch the feed reconnect.
- As Nadia, type something, then **Switch to Sam**, or turn on **Slow** and **Sign
  out**: everything of hers is gone at once. **End session** and sign in as Nadia
  again: it is still there.
- `?design=theme` opens a look, `?theme=dark` opens in dark, and `?demo=loading`,
  `?demo=empty` and `?demo=error` open in that state.

**Answered** lists only what was answered while the page was open, because the demo
API lists pending requests only. A real Linea also sends recent answers again.

## On a real Linea

`pnpm --filter linea-demo-store-approvals start:live`, after the
[setup](../demo-kit/README.md#the-store-demo-needs-github). Report a stock problem, then
decide it in the same page: **Approve** opens one real GitHub issue in your test repository,
and **Reject** opens nothing.

An admin must first assign the reviewer on the GitHub Connection. Here the same person asks
and approves, to keep the demo small; in your app they can be two people. The stock counts
are made up, and the report runs fixed steps with no AI.

## Fonts and pictures

Archivo, under the SIL Open Font License, in `src/fonts` with its license. The flags in `src/agents.tsx` were drawn for this demo.
Nothing is loaded from another site.
