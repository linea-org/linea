# Demo kit

Shared by the three `demo-*` apps. It is not an SDK package and is not published.

- `DemoApi` answers the end-user `/v1` API in memory. Its `fetch` goes into a real
  `LineaUser`, so sign-in, DPoP proofs, retries, response validation and the event
  stream all run in the SDK. It allows 3 event streams at once, as the real API does,
  and has two people, each with their own data.
- `DemoApp` signs the user in, provides the client and draws the demo bar. While nobody
  is signed in it hides the app and does not remove it, so that a leak would show.
- `theme.css` has the shared colours and controls.

The identity provider is skipped: `DemoApp` completes the sign-in itself instead of
sending the browser to a sign-in page and back.
