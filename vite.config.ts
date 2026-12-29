import { defineConfig } from "vite";

const isItchTarget = process.env.SR_MINI_TARGET === "itch";

export default defineConfig({
  define: {
    __ENABLE_SW__: JSON.stringify(!isItchTarget),
  },
  server: {
    port: 5174,
    strictPort: true,
  },
  preview: {
    port: 4174,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false,
    target: "es2022",
    modulePreload: false,
  },
});
