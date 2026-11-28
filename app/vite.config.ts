import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Tauri 用相对路径加载打包后的资源
  base: "./",
  server: {
    port: 5173,
  },
});
