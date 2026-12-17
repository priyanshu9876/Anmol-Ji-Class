import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Django runs on 8001 (8000 is used by another project on this PC)
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:8001" } },
});
