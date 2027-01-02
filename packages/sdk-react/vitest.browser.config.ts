import { defineConfig } from "vitest/config"

// What jsdom cannot show: layout, scrolling, computed motion and where a mouse press lands. Needs `playwright install`.
export default defineConfig({
  test: {
    // The browsers run next to each other, and the tests in one after each other, because many of them time a press.
    projects: (["chromium", "firefox", "webkit"] as const).map((browser) => ({
      test: {
        name: browser,
        include: ["test/browser/*.browser.ts"],
        provide: { browser },
        testTimeout: 30_000,
        hookTimeout: 60_000,
      },
    })),
  },
})
