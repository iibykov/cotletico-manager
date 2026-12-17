import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    proxy: Object.fromEntries(
      ["/api", "/flags", "/stadiums"].map((x) => [x, "http://127.0.0.1:8000"]),
    ),
  },
});
