import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [],
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,js}"],
    clearMocks: true,
    maxWorkers: 1,
    minWorkers: 1,
    env: { VITEST: "true", NODE_ENV: "test" },
    coverage: { reporter: ["text", "html"] },
    server: {
      deps: {
        external: [/node_modules/],
      },
    },
  },
  ssr: {
    external: true,
  },
});
