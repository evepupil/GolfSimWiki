// Ensures `apps/site/src/data/catalog.json` exists before running Next.js dev, typecheck, lint, or build.
// Because `apps/site/src/data/` is gitignored, a fresh clone automatically exports from the local SQLite catalog
// (or falls back to `content/seed/seed-bundle.json` when no local SQLite database exists yet).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const catalogJsonPath = join(root, "apps", "site", "src", "data", "catalog.json");

if (!existsSync(catalogJsonPath)) {
  console.log("apps/site/src/data/catalog.json not found; running `pnpm wiki export` from seed/SQLite...");
  const result = spawnSync("pnpm --silent wiki export", {
    cwd: root,
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
