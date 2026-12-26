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
  // Shared code, such as the error base class, lives in one chunk so `instanceof` agrees across the
  // entry points in CommonJS as it does in ESM.
  splitting: true,
  sourcemap: true,
  target: "es2022",
  platform: "neutral",
  // @linealabs/protocol is not published. It is bundled from source, so the
  // package installs with one runtime dependency (zod), users never end up with
  // two copies of its schemas, and the build has no protocol chunks whose bare
  // imports a bundler's "sideEffects" flag would drop.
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
