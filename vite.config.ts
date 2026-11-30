import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Cross-origin isolation lets onnxruntime-web use multiple threads for on-device
// speech recognition. Everything the app loads is same-origin, so nothing breaks.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    // DuckDB-WASM and onnxruntime-web ship their own workers + .wasm; don't pre-bundle them.
    exclude: ['@duckdb/duckdb-wasm', 'onnxruntime-web'],
  },
  worker: { format: 'es' },
  server: { headers: isolation },
  preview: { headers: isolation },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
