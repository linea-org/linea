import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [
    {
      // CopilotKit's A2UI package needs zod 3's API, as in examples/dev-server.mjs.
      name: "zod-3-for-a2ui",
      enforce: "pre",
      resolveId(source, importer) {
        return source === "zod" && importer?.includes("@a2ui/")
          ? this.resolve("zod/v3", importer, { skipSelf: true })
          : undefined
      },
    },
  ],
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    // For the rule above, and because CopilotKit imports CSS, which Node cannot load.
    server: { deps: { inline: [/@copilotkit\//, /@a2ui\//] } },
  },
})
