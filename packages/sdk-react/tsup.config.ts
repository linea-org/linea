import { defineConfig } from "tsup"

export default defineConfig({
  entry: {
    index: "src/index.ts",
    ui: "src/ui.ts",
    copilotkit: "src/copilotkit.ts",
  },
  format: ["esm", "cjs"],
  dts: {
    resolve: [/^@linealabs\/protocol/],
    compilerOptions: {
      paths: { "@linealabs/protocol/*": ["../protocol/src/*.ts"] },
    },
  },
  clean: true,
  // One copy of the React context for every entry, in CommonJS too.
  splitting: true,
  sourcemap: true,
  target: "es2022",
  platform: "neutral",
  // The bundler drops module-level directives, so restate the client boundary on every emitted file.
  banner: { js: '"use client";' },
  external: [
    "react",
    "react/jsx-runtime",
    "@linealabs/sdk/user",
    "@copilotkit/react-core/v2",
    "zod",
  ],
})
