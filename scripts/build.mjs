import { build } from "esbuild";
import { build as viteBuild } from "vite";

await build({
  entryPoints: ["src/main/main.ts", "src/main/preload.ts"],
  outdir: "dist",
  bundle: true,
  platform: "node",
  format: "cjs",
  outExtension: { ".js": ".cjs" },
  external: ["electron", "@lydell/node-pty", "web-tree-sitter"],
  sourcemap: true,
});
await viteBuild();
