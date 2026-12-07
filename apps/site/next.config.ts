import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

function readTurnstileSiteKeyFromContent(): string {
  if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY.trim() !== "") {
    return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY.trim();
  }
  try {
    const siteJsonPath = resolve(import.meta.dirname, "../../content/site.json");
    const parsed = JSON.parse(readFileSync(siteJsonPath, "utf8")) as { turnstileSiteKey?: string };
    return typeof parsed.turnstileSiteKey === "string" ? parsed.turnstileSiteKey.trim() : "";
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@golfsim/catalog", "@golfsim/sim-core"],
  env: {
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: readTurnstileSiteKeyFromContent(),
  },
};

export default nextConfig;
