import { defineConfig } from "vitest/config"

// What jsdom cannot show: layout, scrolling, computed motion and where a mouse press lands. Needs `playwright install`.
export default defineConfig({
  test: {
    include: ["test/browser/*.browser.ts"],
    // Most of each test is waiting for the buttons to be ready.
    sequence: { concurrent: true },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
