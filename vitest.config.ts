import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify("0.3.0-test"),
  },
  test: {
    environment: "happy-dom",
    globals: false,
    include: ["src/**/__tests__/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: [
        "src/utils/**/*.ts",
        "src/stores/entityStore.ts",
        "src/stores/uiStore.tsx",
        "src/services/configService.ts",
        "src/components/ui/Modal.tsx",
        "src/components/ui/Slider.tsx",
        "src/components/ui/ErrorBoundary.tsx",
      ],
      exclude: ["src/**/__tests__/**"],
      thresholds: {
        statements: 64,
        branches: 50,
        functions: 72,
        lines: 67,
      },
    },
  },
});
