import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/main.ts", "src/owner-reset-link.ts"],
  format: "esm",
  platform: "node",
  target: "node24",
  clean: true,
  noExternal: [/.*/],
  external: ["pg-native"],
  banner: {
    // Bundled CJS deps (pg, pino) call require() on Node builtins.
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});
