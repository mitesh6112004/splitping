import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

const target = process.env.API_TARGET || "http://localhost:5000";
const proxy = { "/api": target, "/socket.io": { target, ws: true } };
export default defineConfig({
  plugins: [react(), tailwind()],
  server: { proxy },
  preview: { proxy },
});
