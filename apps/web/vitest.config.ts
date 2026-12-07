import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// The name labels this package in test output and in the GitHub Actions job summary. The Playwright specs in e2e/
// run in a browser against a build (`pnpm test:e2e`), not in Vitest. `@/` is the tsconfig path to `src/`, resolved
// here too, so code under test imports across folders the same way Next and tsc read it.
export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: `${fileURLToPath(new URL("./src", import.meta.url))}/` }],
  },
  test: { name: "web", exclude: [...configDefaults.exclude, "e2e/**"] },
});
