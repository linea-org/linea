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

- `ConversationView` from `@linealabs/sdk-react/ui`, with its own `Message` and
  `Empty` parts
- Its own `Details` part for the flight change (`src/flight-change.tsx`) and its own
  `labels`: a traveller confirms a change of their own trip, and does not "approve" it
- `--linea-*` values in `src/travel.css`, set once from the page's own colours
- `useConversations` for the trips, and `useLineaUser` to create one

## Try

- Confirm the flight change, or keep it as it is, then wait for the reply. The booking
  next to the chat changes with it. Ask again, or in another trip, and it says that there
  is no other flight.
- **New trip**, then each starter. The airport transfer fails on purpose.
- **Fail next answer**, then confirm, then **Try again**.
- As Nadia, type something, then **Switch to Sam**, or turn on **Slow** and **Sign
  out**: everything of hers is gone at once. **End session** and sign in as Nadia
  again: it is still there.
- `?demo=loading`, `?demo=empty` and `?demo=error` open in that state, and
  `?theme=dark` in dark.

The replies are a fixed script in `src/demo-data.ts`; there is no model. Linea has
no event for a new Message, so a reply arrives whole, not word by word.

## On a real Linea

`pnpm --filter linea-demo-travel-chat start:live`, after the
[setup](../demo-kit/README.md#run-the-demos-on-a-local-linea). Trips, messages and runs are
then real. Your team decides a flight change in the Linea dashboard, and the answer comes
back to the chat. With a model, AI writes the answers, and they are labelled; without one
they are fixed texts. The booking is made up, and nothing is booked.

## Fonts and pictures

Overpass, under the SIL Open Font License, in `src/fonts` with its license. The pictures in `src/posters.tsx` were drawn for this demo.
Nothing is loaded from another site.
