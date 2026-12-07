# GolfSimWiki — Open-Source Indoor Golf Simulator Specs, 2D Room Calculator & 3-Year TCO Builder

**Live Site:** [https://golfsimwiki.com](https://golfsimwiki.com)

**GolfSimWiki** is a neutral, citation-backed indoor golf simulator hardware encyclopedia, millimeter-accurate garage swing & projector optics planner, and 3-year Total Cost of Ownership (TCO) rig builder.

Every specification is stored in canonical integer millimeters (`mm`), grams (`g`), and US dollars (`USD`), backed by verifiable manufacturer or manual citations and a strict three-way missing-value taxonomy (`not_disclosed`, `conflicting`, `not_applicable`).

---

## Try It Live on [GolfSimWiki.com](https://golfsimwiki.com)

| Tool / Section                          | Live Link                                                          | What It Solves                                                                                                                                                                                                             |
| :-------------------------------------- | :----------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Garage Space & Optics Calculator**    | [golfsimwiki.com/calculator/](https://golfsimwiki.com/calculator/) | Real-time 2D top-view & side-view blueprints checking driver ceiling clearance (after hitting mat thickness), 10-ft narrow-garage hitting offset, overhead garage opener collisions, and shadow-free projector throw zones |
| **6-Slot Sim Rig Builder & 3-Year TCO** | [golfsimwiki.com/builder/](https://golfsimwiki.com/builder/)       | 5-point cross-category compatibility audit plus Year-1 upfront vs. 3-Year subscription-inclusive cost (including mandatory vendor unlock fees for GSPro/E6), with PNG blueprint & Reddit Markdown export                   |
| **Side-by-Side Hardware Compare**       | [golfsimwiki.com/compare/](https://golfsimwiki.com/compare/)       | Compare 2–4 models across minimum room clearances, measured vs. calculated ball/club data, and 3-year total cost                                                                                                           |
| **Open Data & Citations Portal**        | [golfsimwiki.com/data/](https://golfsimwiki.com/data/)             | Download normalized CSV/JSON hardware specs, 1,000+ per-claim citations, and LLM-ready plain-text reference files                                                                                                          |

---

## Verified Hardware & Software Catalog (6 Categories)

The current dataset covers **63 real-world models across 25 brands** and **112 cross-category software compatibility & unlock-fee rules**:

- **[Launch Monitors (26 models)](https://golfsimwiki.com/launch-monitors/)** — Photometric camera, Doppler radar, and hybrid units with room depth/ceiling thresholds, hitting zone dimensions, and measured vs. calculated metric flags.
- **[Short-Throw & Laser Projectors (9 models)](https://golfsimwiki.com/projectors/)** — Throw ratios, ANSI/ISO lumens, native resolution/aspect ratio, and optical lens shift for offset mounting.
- **[Enclosures & Impact Screens (10 models)](https://golfsimwiki.com/enclosures/)** — Freestanding enclosures, DIY EMT kits, and retractable screens separating outer metal frame footprint from viewable screen size.
- **[Hitting Mats (7 models)](https://golfsimwiki.com/mats/)** — Full-stance mats and divot strips with exact thickness (deducted from ceiling clearance) and elbow-protection ratings.
- **[Simulation Software (6 packages)](https://golfsimwiki.com/software/)** — GSPro, E6 Connect, Awesome Golf, FSX Play, and more with annual/lifetime billing, GPU tiers, and off-center aim support.
- **[Garage Space Upgrades & Accessories (5 models)](https://golfsimwiki.com/accessories/)** — Side-mount jackshaft garage door openers, ceiling baffles, and protective enclosures for tight bays.

### Popular Guides & Head-to-Head Matchups

- [Best Launch Monitors for 9-Foot Ceilings](https://golfsimwiki.com/guides/9ft-low-ceiling-launch-monitors/)
- [Side-Mounted Launch Monitors for 10-Foot Narrow Garages](https://golfsimwiki.com/guides/10ft-narrow-garage-side-launch-monitors/)
- [Launch Monitors With Zero Mandatory Annual Hardware Fees](https://golfsimwiki.com/guides/no-subscription-launch-monitors/)
- [GSPro Native Compatible Launch Monitors](https://golfsimwiki.com/guides/gspro-native-compatible-launch-monitors/)
- [All Room & Ownership Guides](https://golfsimwiki.com/guides/) · [All Curated Head-to-Head Comparisons](https://golfsimwiki.com/vs/) · [Spec Glossary](https://golfsimwiki.com/glossary/)

Popular comparisons:
[SkyTrak+ vs. Bushnell Launch Pro](https://golfsimwiki.com/vs/skytrak-plus-vs-bushnell-launch-pro/) ·
[Garmin Approach R10 vs. Rapsodo MLM2PRO](https://golfsimwiki.com/vs/garmin-approach-r10-vs-rapsodo-mlm2pro/) ·
[Uneekor EYE MINI vs. Foresight GC3](https://golfsimwiki.com/vs/uneekor-eye-mini-vs-foresight-gc3/) ·
[GSPro vs. E6 Connect](https://golfsimwiki.com/vs/gspro-vs-e6-connect/)

---

## Open Datasets & AI / GEO Endpoints

All structured hardware specifications, software unlock matrices, and primary-source citations are published directly on [GolfSimWiki.com/data/](https://golfsimwiki.com/data/) for builders, researchers, and AI agents:

- **Full Normalized Catalog JSON:** [https://golfsimwiki.com/data/catalog.json](https://golfsimwiki.com/data/catalog.json)
- **Products & Spatial Thresholds CSV:** [https://golfsimwiki.com/data/products.csv](https://golfsimwiki.com/data/products.csv)
- **Per-Claim Official Citations CSV:** [https://golfsimwiki.com/data/sources.csv](https://golfsimwiki.com/data/sources.csv)
- **AI / LLM Index (`llms.txt`):** [https://golfsimwiki.com/llms.txt](https://golfsimwiki.com/llms.txt)
- **Complete Plain-Text Hardware & TCO Reference (`llms-full.txt`):** [https://golfsimwiki.com/llms-full.txt](https://golfsimwiki.com/llms-full.txt)

> **Attribution:** If you cite these datasets, publish derivative comparisons, or embed calculations powered by this repository, please link back to [GolfSimWiki.com](https://golfsimwiki.com).

---

## Why We Built This

Most home simulator planners assume an empty rectangular box, push one retailer's bundles, or hide recurring software unlock subscriptions. GolfSimWiki focuses on four practical engineering gaps:

1. **Narrow-garage hitting offset & obstacle clearance** — Calculates lateral ball offset in 9–11 ft single-car bays, deducts hitting mat thickness from driver ceiling clearance, and flags center overhead garage door opener collisions.
2. **Unified room + optics + hardware geometry** — Links room dimensions, enclosure outer frame depth, rear bounce-back air buffer, launch monitor placement, and projector shadow-free throw ranges in one deterministic calculation engine.
3. **Transparent 3-Year Total Cost of Ownership (3-Year TCO)** — Breaks down upfront hardware MSRP, mandatory manufacturer connector tiers (e.g., Foresight+ Gold, Uneekor Pro Package, Rapsodo Core), and third-party course software renewals side by side.
4. **Zero-backend static architecture** — Static export on Cloudflare Workers with shareable URL-encoded builds, browser-side 1600×1000 PNG blueprint cards, and Reddit-ready Markdown build tables—no login wall required.

---

## Architecture & Repository Layout

This repository is a strict TypeScript `pnpm` monorepo with unidirectional layer boundaries:

```text
GolfSimWiki/
├── packages/
│   ├── catalog/    # Category schemas, mm/g/USD unit conversion, missing-value taxonomy, derived stats
│   ├── sim-core/   # Pure-function swing envelope, offset, obstacle, projector optics, 3-yr TCO & URL codec
│   ├── storage/    # Local SQLite catalog repository, migrations, backups & source-age audits
│   └── build/      # Static asset exporter, open-data/GEO generator (llms.txt, CSV, sitemap) & link auditor
├── apps/
│   ├── site/       # Next.js 16 static-export web app (React 19, Tailwind CSS 4, 2D SVG blueprints)
│   └── cli/        # `pnpm wiki` CLI for seeding, validating, ingesting, exporting & pre-flight checks
├── content/        # Category definitions, curated VS matchups, scenario guides, retailer config & seed data
└── scripts/        # Build helpers and local multi-viewport verification scripts
```

---

## Local Development

### Prerequisites

- **Node.js** `>= 24.0.0`
- **pnpm** `>= 10.0.0`

### Quick Start

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Start the local dev server (automatically exports built-in seed data if no local DB exists)
pnpm dev
```

Open `http://localhost:3000` in your browser.

### Quality Gates & Verification

```bash
# Run Prettier check, ESLint, strict TypeScript typecheck, Vitest unit tests, and full static build
pnpm check

# Run unit tests only
pnpm test

# Run full static build + GEO/open-data export + dead-link audit without deploying
pnpm wiki deploy --dry-run
```

### Data & CLI Commands

```bash
pnpm wiki seed                                           # Initialize local SQLite DB from content/seed/
pnpm wiki status                                         # Inspect category and brand catalog counts
pnpm wiki source-age --days 30                           # Audit stale MSRP or subscription records
pnpm wiki check --file <submission.json>                 # Validate candidate spec JSON and https:// citations
pnpm wiki ingest --file <submission.json>                # Upsert validated records into local SQLite DB
pnpm wiki export                                         # Export static catalog bundle for the web app
pnpm wiki postbuild                                      # Generate llms.txt, CSV/JSON datasets, sitemap & run audit
```

---

## Contributing Spec Fixes & New Models

Hardware prices, firmware unlocks, and subscription tiers change frequently in indoor golf. Contributions are welcome:

1. **Spot a spec or subscription change?** Open an issue with a link to the official manufacturer spec sheet, PDF manual, or pricing page.
2. **Want to add a model or matchup?** Submit a pull request updating the seed records in `content/seed/sources/` or curated lists in `content/curated-vs.json` and `content/guides.json`, then verify everything passes with `pnpm check`.

---

## Built With

[Next.js](https://nextjs.org/) · [React](https://react.dev/) · [TypeScript](https://www.typescriptlang.org/) · [Tailwind CSS](https://tailwindcss.com/) · [Vitest](https://vitest.dev/) · [Cloudflare Workers](https://workers.cloudflare.com/)

---

## License

This project is open-sourced under the [MIT License](./LICENSE).

For methodology, open datasets, and full interactive tools, visit **[GolfSimWiki.com](https://golfsimwiki.com)**.
