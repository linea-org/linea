---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

`@linealabs/sdk/webhooks` adds `verifyWebhookRequest`, which takes a standard `Request` or the headers and raw body, and `signTestWebhook` for testing an endpoint. It now exports the `WebhookEnvelope` and `EventType` types.

The fake from `@linealabs/sdk/testing` also gives its webhook events as signed requests.
