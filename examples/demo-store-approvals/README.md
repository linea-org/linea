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

`ApprovalQueue` from `@linealabs/sdk-react/ui`, and each way to change it:

| Tab         | Changed with                                                    |
| ----------- | --------------------------------------------------------------- |
| **Default** | Nothing                                                         |
| **Theme**   | `--linea-*` values in `src/store.css`                           |
| **Classes** | `classNames`, for the store's own buttons                       |
| **Parts**   | `components` and `labels`, for a sum in place of the details    |
| **Hooks**   | Only `useApprovalRequests`, `useDecision` and `useApprovalCard` |

## Try

- Wait 8 seconds: a fifth request arrives over the event stream.
- **Fail next answer**, then approve, then **Try again**, in any tab.
- **Expire one**, **Approve on timeout** and **Cancel one** show the other ways a
  request can end.
- **Offline**, then **Normal**, to watch the feed reconnect.
- As Nadia, type something, then **Switch to Sam**, or turn on **Slow** and **Sign
  out**: everything of hers is gone at once. **End session** and sign in as Nadia
  again: it is still there.
- `?design=theme` opens a tab, `?theme=dark` opens in dark, and `?demo=loading`,
  `?demo=empty` and `?demo=error` open in that state.

**Answered** lists only what was answered while the page was open, because the API
lists waiting requests only.
