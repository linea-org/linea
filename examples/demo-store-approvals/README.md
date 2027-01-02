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

In every look, the title of an open request stays in sight while the page scrolls
(`demo-kit/src/theme.css`).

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

**Answered** lists only what was answered while the page was open, because the API
lists pending requests only.

## Fonts and pictures

Archivo, under the SIL Open Font License, in `src/fonts` with its license. The flags in `src/agents.tsx` were drawn for this demo.
Nothing is loaded from another site.
