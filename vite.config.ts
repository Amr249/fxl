import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import { generateConsoleIndex } from "./scripts/console-index.mjs";

generateConsoleIndex();

export default defineConfig({
  plugins: [
    {
      name: "staff-guide",
      apply: "serve",
      configureServer(server) {
        let timer: ReturnType<typeof setTimeout>;
        server.watcher.on("all", (_, file) => {
          if (!/[/\\]src[/\\].*\.tsx?$/.test(file)) return;
          clearTimeout(timer);
          timer = setTimeout(generateConsoleIndex, 300);
        });
      },
    },
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
