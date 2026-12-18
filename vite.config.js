import { renameSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function splitHostEntrypointsPlugin() {
  return {
    name: "split-host-entrypoints",
    closeBundle() {
      const distDir = resolve(import.meta.dirname, "dist");
      const srcIndex = resolve(distDir, "index.html");
      const dstBrownlow = resolve(distDir, "brownlow.html");
      // Rename dist/index.html -> dist/brownlow.html so Vercel host rewrites
      // run on "/" and serve /arcade.html for *arcade* domains cleanly.
      if (existsSync(srcIndex)) {
        renameSync(srcIndex, dstBrownlow);
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), splitHostEntrypointsPlugin()],
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        arcade: resolve(import.meta.dirname, "arcade.html"),
      },
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: "vendor-supabase",
              test: /node_modules[\\/]@supabase[\\/]/,
              priority: 15,
            },
            {
              name: "data-player-history",
              test: /src[\\/]data[\\/]playerHistory\.js$/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
