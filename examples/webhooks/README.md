# Webhooks example

Receives Linea webhooks in a plain Node server: it verifies each request, skips
an event it has already handled and calls a handler for the event's type. It
needs no Linea account, because it can send itself a signed test event.

## Run

```sh
pnpm install
export LINEA_WEBHOOK_SECRET=local-test-secret
pnpm --filter linea-webhooks-example start
```

In a second terminal, with the same secret:

```sh
export LINEA_WEBHOOK_SECRET=local-test-secret
pnpm --filter linea-webhooks-example send-test-event
```

The first terminal prints the handled event, the second the `204` it got back.

## With a real Environment

Register your endpoint's public HTTPS address and set `LINEA_WEBHOOK_SECRET` to
the secret Linea returns; see the
[SDK README](../../packages/sdk/README.md#webhooks). The server listens on
`127.0.0.1` only, so put it behind your proxy or tunnel. It remembers handled
events in memory; keep their ids in your database instead.
