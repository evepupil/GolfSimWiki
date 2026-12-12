// Automated visual acceptance screenshot probe using local Windows Edge (with Chromium fallback).
// Usage:
//   1. Against static export output (`apps/site/out`):
//      node scripts/screenshot.mjs [sceneName...]
//   2. Against a running dev/preview server:
//      node scripts/screenshot.mjs --url http://127.0.0.1:3456 [sceneName...]
// Outputs PNG screenshots to `artifacts/screens/`.

import { chromium } from "playwright";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const OUT_DIR = "apps/site/out";
const SHOT_DIR = "artifacts/screens";
const CATALOG_FILE = "apps/site/src/data/catalog.json";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function parseCliArgs(argv) {
  let targetOrigin = null;
  const requestedScenes = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--url") {
      const next = argv[i + 1];
      if (!next) {
        throw new Error("Missing URL value after --url (expected e.g. --url http://127.0.0.1:3456)");
      }
      targetOrigin = next.replace(/\/+$/, "");
      i += 1;
    } else if (arg.startsWith("--url=")) {
      targetOrigin = arg.slice("--url=".length).replace(/\/+$/, "");
    } else if (!arg.startsWith("--")) {
      requestedScenes.push(arg);
    }
  }

  return { targetOrigin, requestedScenes };
}

function resolveStaticFile(pathname) {
  let decodedPath = "/";
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    decodedPath = pathname;
  }

  const safeRelative = normalize(decodedPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const candidates = [
    join(OUT_DIR, safeRelative),
    join(OUT_DIR, `${safeRelative}.html`),
    join(OUT_DIR, safeRelative, "index.html"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

async function startStaticOutServer() {
  if (!existsSync(join(OUT_DIR, "index.html"))) {
    throw new Error(
      `Static build output not found at ${OUT_DIR}/index.html. Run "pnpm build" first or pass "--url http://127.0.0.1:3000".`,
    );
  }

  const server = createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const file = resolveStaticFile(reqUrl.pathname);

    if (!file) {
      const notFoundPage = join(OUT_DIR, "404.html");
      if (existsSync(notFoundPage)) {
        res.writeHead(404, { "content-type": MIME_TYPES[".html"] });
        res.end(readFileSync(notFoundPage));
        return;
      }
      res.writeHead(404, { "content-type": MIME_TYPES[".txt"] });
      res.end("404 Not Found");
      return;
    }

    const mime = MIME_TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": mime });
    res.end(readFileSync(file));
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind ephemeral local port for static screenshot server.");
  }

  return {
    origin: `http://127.0.0.1:${String(address.port)}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
  };
}

function loadCatalogFixtures() {
  if (!existsSync(CATALOG_FILE)) {
    return {
      primaryMonitorSlug: "uneekor-eye-mini-lite",
      conflictBuilderQuery: "w=2896&d=3962&h=2515&gh=1854&hand=b&mt=50&ar=16%3A9&op=1",
      comparePath: "/compare/",
    };
  }

  const catalog = JSON.parse(readFileSync(CATALOG_FILE, "utf8"));
  const products = Array.isArray(catalog.products) ? catalog.products : [];
  const monitors = products.filter((p) => p.category === "launch-monitor");
  const projectors = products.filter((p) => p.category === "projector");
  const enclosures = products.filter((p) => p.category === "enclosure");
  const mats = products.filter((p) => p.category === "mat");
  const softwareList = products.filter((p) => p.category === "software");

  const primaryMonitorSlug = monitors[0]?.slug ?? "uneekor-eye-mini-lite";

  // Pick a radar or overhead monitor if available to trigger depth/ceiling conflict in a compact 9.5'x13'x8'3" garage
  const conflictMonitor =
    monitors.find(
      (m) => m.slug.includes("mevo") || m.slug.includes("r10") || m.slug.includes("xo") || m.slug.includes("falcon"),
    ) ?? monitors[0];

  const conflictParams = new URLSearchParams({
    w: "2896",
    d: "3962",
    h: "2515",
    gh: "1854",
    hand: "b",
    mt: "50",
    ar: "16:9",
    op: "1",
  });
  if (conflictMonitor?.slug) conflictParams.set("lm", conflictMonitor.slug);
  if (enclosures[0]?.slug) conflictParams.set("enc", enclosures[0].slug);
  if (projectors[0]?.slug) conflictParams.set("pj", projectors[0].slug);
  if (mats[0]?.slug) conflictParams.set("mat", mats[0].slug);
  const gspro = softwareList.find((s) => s.slug === "gspro") ?? softwareList[0];
  if (gspro?.slug) conflictParams.set("sw", gspro.slug);

  let comparePath = "/compare/";
  if (monitors.length >= 2) {
    comparePath = `/compare/?models=${monitors[0].slug},${monitors[1].slug}`;
  } else if (monitors.length === 1) {
    comparePath = `/compare/?models=${monitors[0].slug}`;
  }

  return {
    primaryMonitorSlug,
    conflictBuilderQuery: conflictParams.toString(),
    comparePath,
  };
}

const desktop = { viewport: { width: 1440, height: 900 } };
const laptop = { viewport: { width: 1024, height: 768 } };
const tablet = { viewport: { width: 800, height: 900 } };
const mobile = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
};
const dark = { ...desktop, colorScheme: "dark" };

async function triggerEmptyFilterResults(page) {
  const filterInput = page.locator('main input[type="search"]').first();
  if ((await filterInput.count()) > 0) {
    await filterInput.fill("no-matching-model-xyz-0");
    await page.waitForTimeout(200);
  }
}

async function switchToMetricUnits(page) {
  const metricBtn = page.getByRole("radio", { name: /Metric/i }).first();
  if ((await metricBtn.count()) > 0) {
    await metricBtn.click();
    await page.waitForTimeout(200);
    return;
  }
  const fallbackBtn = page.locator("header button", { hasText: "m / cm" }).first();
  if ((await fallbackBtn.count()) > 0) {
    await fallbackBtn.click();
    await page.waitForTimeout(200);
  }
}

function buildScenes(fixtures) {
  // 10' W x 16' D x 9'0" H single-car narrow garage with overhead opener -> lateral offset + opener conflict
  const narrowCalculatorPath = "/calculator/?w=3048&d=4877&h=2743&gh=1803&hand=r&mt=38&ar=4%3A3&op=1";
  const conflictBuilderPath = `/builder/?${fixtures.conflictBuilderQuery}`;
  const productDetailPath = `/launch-monitors/${fixtures.primaryMonitorSlug}/`;

  return {
    // 1. Homepage
    "home-desktop": { context: desktop, path: "/" },
    "home-desktop-full": { context: desktop, path: "/", fullPage: true },
    "home-laptop": { context: laptop, path: "/" },
    "home-tablet": { context: tablet, path: "/" },
    "home-mobile": { context: mobile, path: "/", fullPage: true },
    "home-dark": { context: dark, path: "/" },

    // 2. Narrow-Garage Offset Calculator Page (1440, Metric 1440, 1024, 800, 390, Dark)
    "calculator-desktop": { context: desktop, path: narrowCalculatorPath, fullPage: true },
    "calculator-metric-desktop": {
      context: desktop,
      path: narrowCalculatorPath,
      act: switchToMetricUnits,
      fullPage: true,
    },
    "calculator-laptop": { context: laptop, path: narrowCalculatorPath },
    "calculator-tablet": { context: tablet, path: narrowCalculatorPath },
    "calculator-mobile": { context: mobile, path: narrowCalculatorPath, fullPage: true },
    "calculator-dark": { context: dark, path: narrowCalculatorPath },

    // 3. Sim Builder Conflict & 3-Year TCO Audit Page (1440, 1024, 800, 390, Dark)
    "builder-conflict-desktop": { context: desktop, path: conflictBuilderPath, fullPage: true },
    "builder-conflict-laptop": { context: laptop, path: conflictBuilderPath },
    "builder-conflict-tablet": { context: tablet, path: conflictBuilderPath },
    "builder-conflict-mobile": { context: mobile, path: conflictBuilderPath, fullPage: true },
    "builder-conflict-dark": { context: dark, path: conflictBuilderPath },

    // 4. Launch Monitors Filter Page & Empty Filter Results State
    "launch-monitors-desktop": { context: desktop, path: "/launch-monitors/", fullPage: true },
    "launch-monitors-mobile": { context: mobile, path: "/launch-monitors/", fullPage: true },
    "launch-monitors-dark": { context: dark, path: "/launch-monitors/" },
    "filter-empty-desktop": {
      context: desktop,
      path: "/launch-monitors/",
      act: triggerEmptyFilterResults,
    },
    "filter-empty-dark": {
      context: dark,
      path: "/launch-monitors/",
      act: triggerEmptyFilterResults,
    },

    // 5. Single Product Detail Page
    "product-desktop": { context: desktop, path: productDetailPath, fullPage: true },
    "product-mobile": { context: mobile, path: productDetailPath, fullPage: true },
    "product-dark": { context: dark, path: productDetailPath },

    // 6. Compare Page (?models=...)
    "compare-desktop": { context: desktop, path: fixtures.comparePath, fullPage: true },
    "compare-mobile": { context: mobile, path: fixtures.comparePath, fullPage: true },
    "compare-dark": { context: dark, path: fixtures.comparePath },

    // 7. Open Data Page
    "data-desktop": { context: desktop, path: "/data/", fullPage: true },
    "data-mobile": { context: mobile, path: "/data/", fullPage: true },
    "data-dark": { context: dark, path: "/data/" },

    // 8. Content growth pages: topic hubs, model space requirements, scenario guides, head-to-heads
    "hub-ceiling-desktop": { context: desktop, path: "/guides/golf-simulator-ceiling-height/", fullPage: true },
    "hub-garage-desktop": { context: desktop, path: "/guides/garage-golf-simulator/", fullPage: true },
    "hub-projector-desktop": { context: desktop, path: "/guides/golf-simulator-projector-distance/", fullPage: true },
    "hub-room-mobile": { context: mobile, path: "/guides/golf-simulator-room-size/", fullPage: true },
    "hub-ceiling-dark": { context: dark, path: "/guides/golf-simulator-ceiling-height/" },
    "space-desktop": {
      context: desktop,
      path: "/launch-monitors/garmin-approach-r10/space-requirements/",
      fullPage: true,
    },
    "space-mobile": {
      context: mobile,
      path: "/launch-monitors/uneekor-eye-xo2/space-requirements/",
      fullPage: true,
    },
    "space-dark": { context: dark, path: "/launch-monitors/square-golf-omni/space-requirements/", fullPage: true },
    "guide-8ft-desktop": { context: desktop, path: "/guides/8ft-ceiling-golf-simulator/", fullPage: true },
    "guide-projector-mobile": { context: mobile, path: "/guides/4k-short-throw-golf-sim-projectors/", fullPage: true },
    "guides-index-desktop": { context: desktop, path: "/guides/", fullPage: true },
    "vs-lm-desktop": { context: desktop, path: "/vs/foresight-gcquad-vs-trackman-io/", fullPage: true },
    "vs-software-mobile": { context: mobile, path: "/vs/gspro-vs-awesome-golf/", fullPage: true },
    "vs-mat-dark": {
      context: dark,
      path: "/vs/sigpro-softy-vs-fiberbuilt-grass-series-hourglass-pro/",
      fullPage: true,
    },

    // 9. Contact & Spec Corrections Page
    "contact-desktop": {
      context: desktop,
      path: "/contact/?reason=spec-correction&model=garmin-approach-r50",
      fullPage: true,
      waitUntil: "load",
    },
    "contact-mobile": {
      context: mobile,
      path: "/contact/?reason=spec-correction&model=garmin-approach-r50",
      fullPage: true,
      waitUntil: "load",
    },
    "contact-dark": {
      context: dark,
      path: "/contact/?reason=spec-correction&model=garmin-approach-r50",
      waitUntil: "load",
    },
  };
}

async function launchEdgeOrChromium() {
  try {
    return await chromium.launch({ channel: "msedge" });
  } catch {
    console.warn("Windows Edge (msedge) channel unavailable; falling back to bundled Chromium.");
    return await chromium.launch();
  }
}

const { targetOrigin, requestedScenes } = parseCliArgs(process.argv.slice(2));
const fixtures = loadCatalogFixtures();
const SCENES = buildScenes(fixtures);
const sceneNames = requestedScenes.length > 0 ? requestedScenes : Object.keys(SCENES);

for (const name of sceneNames) {
  if (!SCENES[name]) {
    throw new Error(`Unknown screenshot scene "${name}". Available: ${Object.keys(SCENES).join(", ")}`);
  }
}

mkdirSync(SHOT_DIR, { recursive: true });

const staticServer = targetOrigin === null ? await startStaticOutServer() : null;
const baseOrigin = targetOrigin ?? staticServer.origin;
const browser = await launchEdgeOrChromium();

try {
  for (const name of sceneNames) {
    const scene = SCENES[name];
    const context = await browser.newContext({
      ...scene.context,
      reducedMotion: "reduce",
    });

    if (scene.context.colorScheme === "dark") {
      await context.addInitScript(() => {
        const applyDarkClass = () => {
          if (document.documentElement) {
            document.documentElement.classList.add("dark");
          }
        };
        if (document.documentElement) {
          applyDarkClass();
        } else {
          window.addEventListener("DOMContentLoaded", applyDarkClass, { once: true });
        }
      });
    }

    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        errors.push(msg.text());
      }
    });

    const waitUntilMode = scene.waitUntil ?? "networkidle";
    await page.goto(`${baseOrigin}${scene.path}`, { waitUntil: waitUntilMode });
    await page.evaluate(() => document.fonts.ready);
    if (waitUntilMode === "load") {
      await page.waitForTimeout(800);
    }

    if (scene.act) {
      await scene.act(page);
    }

    if (scene.fullPage === true) {
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += Math.max(200, window.innerHeight / 2)) {
          window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        window.scrollTo(0, 0);
      });
      if (waitUntilMode === "networkidle") {
        await page.waitForLoadState("networkidle");
      }
    }

    const imagesReady = await page.evaluate(async () => {
      const visibleImages = [...document.images].filter((img) => {
        const rect = img.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.bottom > 0 &&
          rect.top < window.innerHeight &&
          rect.right > 0 &&
          rect.left < window.innerWidth
        );
      });
      const decodeAll = Promise.all(visibleImages.map((img) => img.decode().catch(() => undefined))).then(() => true);
      const timeout = new Promise((resolve) => setTimeout(() => resolve(false), 5000));
      return Promise.race([decodeAll, timeout]);
    });

    if (!imagesReady) {
      errors.push("visible images timed out decoding");
    }

    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );

    const outputPath = join(SHOT_DIR, `${name}.png`);
    await page.screenshot({
      path: outputPath,
      fullPage: scene.fullPage === true,
    });
    console.log(`${name}: ok${errors.length > 0 ? ` (errors: ${errors.join(" | ")})` : ""}`);
    await context.close();
  }
} finally {
  await browser.close();
  if (staticServer !== null) {
    await staticServer.close();
  }
}
