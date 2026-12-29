import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { test } from "node:test"
import { pathToFileURL } from "node:url"
import { JSDOM, VirtualConsole } from "jsdom"

const example = join(import.meta.dirname, "..")
const approvalRequestId = "30000000-0000-4000-8000-000000000003"

function openPage() {
  const errors = []
  const virtualConsole = new VirtualConsole().on("jsdomError", (error) =>
    errors.push(error)
  )
  const { window } = new JSDOM('<!doctype html><div id="root"></div>', {
    url: "http://localhost:4100/",
    pretendToBeVisual: true,
    virtualConsole,
  })
  window.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // The bundle is a module, which jsdom cannot run, so it runs here against the page's globals.
  for (const name of Object.getOwnPropertyNames(window)) {
    if (name in globalThis && !/Event|^navigator$/.test(name)) continue
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => window[name],
    })
  }
  globalThis.fetch = () => Promise.reject(new TypeError("The test is offline"))
  return { window, errors }
}

async function until(condition, what) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = condition()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`Timed out waiting for ${what}`)
}

function send(window, textarea, text) {
  Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    "value"
  ).set.call(textarea, text)
  textarea.dispatchEvent(new window.Event("input", { bubbles: true }))
  textarea.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true })
  )
}

test("the built page loads and its chat answers a turn", async () => {
  execFileSync(process.execPath, ["../dev-server.mjs", "build"], {
    cwd: example,
    stdio: "inherit",
  })
  const { window, errors } = openPage()
  await import(pathToFileURL(join(example, "dist/main.js")).href)
  const textarea = await until(
    () => window.document.querySelector("textarea"),
    "the chat input"
  )
  const page = () => window.document.body.textContent

  send(window, textarea, "hello")
  await until(
    () => page().includes("Send me the id of a pending Approval Request"),
    "an answer to a message with no id"
  )
  // The chat draws a new input once it has a first message.
  send(
    window,
    window.document.querySelector("textarea"),
    `Approve ${approvalRequestId}`
  )
  await until(
    () => page().includes(`Approval Request ${approvalRequestId} shows below`),
    "an answer naming the Approval Request"
  )
  assert.deepEqual(errors, [])
  window.close()
})
