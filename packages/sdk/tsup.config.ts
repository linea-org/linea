import { defineConfig } from "tsup"

const protocolEntries = [
  "errors",
  "events",
  "operations",
  "resources",
  "shared",
  "webhooks",
]

export default defineConfig({
  entry: {
    index: "src/index.ts",
    user: "src/user.ts",
    webhooks: "src/webhooks.ts",
    server: "src/server.ts",
    testing: "src/testing.ts",
  },
  format: ["esm", "cjs"],
  dts: {
    resolve: [/^@linealabs\/protocol/],
    compilerOptions: {
      paths: { "@linealabs/protocol/*": ["../protocol/src/*.ts"] },
    },
  },
  clean: true,
  // Shared code lives in one chunk so `instanceof` agrees across entry points.
  splitting: true,
  sourcemap: true,
  target: "es2022",
  platform: "neutral",
  // @linealabs/protocol is unpublished, so bundle its source: one runtime
  // dependency (zod), one copy of the schemas, and no chunk a `sideEffects` flag
  // could drop.
  noExternal: ["@linealabs/protocol"],
  esbuildOptions(options) {
    options.alias = {
      ...options.alias,
      "@linealabs/protocol": "../protocol/src/index.ts",
      ...Object.fromEntries(
        protocolEntries.map((name) => [
          `@linealabs/protocol/${name}`,
          `../protocol/src/${name}.ts`,
        ])
      ),
    }
  },
})
