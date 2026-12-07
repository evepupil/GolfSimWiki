// Next.js 16 on Windows static export (`output: "export"`) writes nested RSC prefetch segment files
// inside directories such as `calculator/__next.calculator/__PAGE__.txt`, whereas the client router
// requests flattened dot-separated filenames `calculator/__next.calculator.__PAGE__.txt`.
// Flattening those `__next.*` directories post-build prevents 404s on client link prefetching.
// On Linux/macOS builds where Next.js already emits flattened files, this script is a safe no-op.
import { existsSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const outDir = process.argv[2] ?? "out";

if (!existsSync(outDir)) {
  process.exit(0);
}

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const fullPath = join(dir, name);
    return statSync(fullPath).isDirectory() ? filesUnder(fullPath) : [fullPath];
  });
}

let fixed = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const fullPath = join(dir, name);
    if (!statSync(fullPath).isDirectory()) continue;
    if (name.startsWith("__next.")) {
      for (const file of filesUnder(fullPath)) {
        const flat = `${name}.${relative(fullPath, file).split(sep).join(".")}`;
        renameSync(file, join(dir, flat));
        fixed += 1;
      }
      rmSync(fullPath, { recursive: true, force: true });
    } else {
      walk(fullPath);
    }
  }
}

walk(outDir);
console.log(`fix-export-segments: ${String(fixed)} segment file(s) flattened`);
