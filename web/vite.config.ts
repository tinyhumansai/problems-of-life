import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { repoData } from "./vite/repo-data.ts";
import { siteFiles } from "./vite/site-files.ts";

// The Go backend (tinyhumansai/pol-golang-backend) serves /api; in development Vite proxies to it.
const api = process.env.POL_API_URL ?? "http://127.0.0.1:8080";

export default defineConfig({
  plugins: [react(), tailwindcss(), repoData(), siteFiles()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  server: { port: 5173, proxy: { "/api": api } },
  preview: { port: 5173, proxy: { "/api": api } },
  build: { chunkSizeWarningLimit: 900 },
  test: { include: ["src/**/*.test.ts", "vite/**/*.test.ts"], environment: "node" },
});
