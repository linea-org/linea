# Travel chat demo

Fernway, a made-up travel assistant. It answers questions about a trip and asks
before it changes a booking.

## Run it

```sh
pnpm install
pnpm --filter linea-demo-travel-chat start
```

Open http://localhost:4111. Set `PORT` to use another port.

## What it uses

- `ConversationView` from `@linealabs/sdk-react/ui`, with its own `Empty` part for
  the starters
- `useConversations` for the trips, and `useLineaUser` to create one

## Try

- Approve or reject the flight change, then wait for the reply.
- **New trip**, then each starter. The airport transfer fails on purpose.
- **Fail next answer**, then approve, then **Try again**.
- As Nadia, type something, then **Switch to Sam**, or turn on **Slow** and **Sign
  out**: everything of hers is gone at once. **End session** and sign in as Nadia
  again: it is still there.
- `?demo=loading`, `?demo=empty` and `?demo=error` open in that state, and
  `?theme=dark` in dark.

The replies are a fixed script in `src/demo-data.ts`; there is no model. Linea has
no event for a new Message, so a reply arrives whole, not word by word.
