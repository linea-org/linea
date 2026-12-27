import { defineConfig } from "tsup"

export default defineConfig({
  entry: { bin: "src/bin.ts" },
  format: ["esm"],
  platform: "node",
  target: "node20",
  clean: true,
  // The command installs as one file: the SDK is not on npm yet.
  noExternal: ["@linealabs/sdk", "zod"],
})
