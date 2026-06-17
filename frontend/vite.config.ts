import path from "path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    // In dev: proxy /api → backend so the React app uses the same relative
    // paths as in production (where nginx handles the proxy).
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
        // SSE streams must not be buffered
        configure: (proxy) => {
          proxy.on("proxyReq", (_proxyReq, _req, res) => {
            res.setHeader("X-Accel-Buffering", "no");
          });
        },
      },
    },
  },
})
