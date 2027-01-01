import { http, HttpResponse } from "msw"
import { expect, it } from "vitest"
import { apiBaseUrl, server } from "./server.js"

// Guards patches/@mswjs__interceptors: without it undici throws an uncaught `assert(!this.aborted)`, which fails the run.
// Node cancels an unread response the same way when it is garbage collected. Drop both once the fix is released:
// https://github.com/mswjs/interceptors/issues/893
it("lets a mocked stream be cancelled from a timer", async () => {
  let isCancelled = false
  server.use(
    http.get(
      `${apiBaseUrl}/stream`,
      () =>
        new HttpResponse(
          new ReadableStream({
            start: (controller) =>
              controller.enqueue(new TextEncoder().encode(": open\n\n")),
            cancel: () => {
              isCancelled = true
            },
          }),
          { headers: { "content-type": "text/event-stream" } }
        )
    )
  )
  const response = await fetch(`${apiBaseUrl}/stream`)
  await new Promise<void>((resolve, reject) => {
    setTimeout(() => {
      response.body?.cancel().then(resolve, reject)
    }, 0)
  })
  await expect.poll(() => isCancelled).toBe(true)
})
