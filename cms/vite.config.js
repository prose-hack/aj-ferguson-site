import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    outDir: "../admin/cms",
    emptyOutDir: true,
    chunkSizeWarningLimit: 3000,
    rolldownOptions: {
      input: "main.js",
      output: {
        entryFileNames: "sveltia-cms.js"
      }
    }
  }
});
