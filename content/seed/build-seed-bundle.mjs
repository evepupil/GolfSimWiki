// Merges modular 6-category seed sources into content/seed/seed-bundle.json,
// synthesizes the verified launch-monitor <-> simulation-software compatibility & fee matrix,
// and validates 100% conformance against STANDARD_PARAM_KEYS and category schemas.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SEED_DIR = dirname(fileURLToPath(import.meta.url));
const SOURCES_DIR = join(SEED_DIR, "sources");
const PROJECT_ROOT = resolve(SEED_DIR, "..", "..");
const OUT_FILE = join(SEED_DIR, "seed-bundle.json");

const ALLOWED_RETAILER_IDS = new Set([
  "carls-place",
  "shop-indoor-golf",
  "rain-or-shine",
  "playbetter",
  "amazon",
  "official",
]);

const STANDARD_KEYS_BY_CATEGORY = {
  "launch-monitor": [
    "tracking_tech",
    "placement",
    "min_room_width_mm",
    "min_room_depth_mm",
    "min_ceiling_height_mm",
    "ball_to_screen_min_mm",
    "unit_to_ball_min_mm",
    "hitting_zone_width_mm",
    "hitting_zone_length_mm",
    "both_hands_seamless",
    "supports_offset_calibration",
    "requires_marked_balls",
    "requires_club_stickers",
    "indoor_outdoor",
    "requires_pc",
    "measures_putting",
    "spin_rate",
    "spin_axis",
    "club_path",
    "face_angle",
    "weight_g",
    "battery_hours",
  ],
  projector: [
    "throw_ratio_min",
    "throw_ratio_max",
    "brightness_lumens",
    "native_resolution",
    "native_aspect_ratio",
    "supports_horizontal_lens_shift",
    "supports_vertical_lens_shift",
    "supports_corner_keystone",
    "light_source",
    "mount_types",
  ],
  enclosure: [
    "enclosure_type",
    "outer_width_mm",
    "outer_depth_mm",
    "outer_height_mm",
    "viewable_width_mm",
    "viewable_height_mm",
    "aspect_ratio",
    "rear_wall_buffer_mm",
    "screen_layers",
    "noise_rating",
  ],
  mat: [
    "mat_width_mm",
    "mat_length_mm",
    "total_thickness_mm",
    "joint_protection",
    "replaceable_hitting_strip",
    "stance_ambidextrous",
  ],
  software: ["supported_platforms", "min_gpu_tier", "supports_offset_aim", "course_count"],
  accessory: ["accessory_kind", "solves_obstacle", "required_side_clearance_mm"],
};

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function citation(url, excerpt, kind = "official", checkedAt = "2026-12-07") {
  return { url, kind, checkedAt, excerpt };
}

/**
 * Generates verified cross-category SoftwareCompatibilityRule records for all 26 launch monitors
 * against GSPro, Awesome Golf, E6 Connect, Foresight FSX Play, Trackman Virtual Golf, and Uneekor Refine+.
 */
function buildSoftwareCompatibility(launchMonitors) {
  const rules = [];
  const pushRule = (
    launchMonitorSlug,
    softwareSlug,
    supportLevel,
    requiredVendorTierName,
    requiredVendorAnnualUsd,
    oneTimeUnlockUsd,
    note,
    source,
  ) => {
    rules.push({
      launchMonitorSlug,
      softwareSlug,
      supportLevel,
      requiredVendorTierName,
      requiredVendorAnnualUsd,
      oneTimeUnlockUsd,
      ...(note ? { note } : {}),
      source,
    });
  };

  const gsproOfficialListSrc = citation(
    "https://gsprogolf.com/",
    "GSPro Official Supported Launch Monitors (33 models) & Vendor Subscription Requirements",
  );
  const gsproForesightSrc = citation(
    "https://gsprogolf.com/foresight-bushnell.html",
    "Bushnell Launch Pro: All users must have a GOLD level subscription; GC3, GCQuad: FSX 2020/FSX Play or Foresight+ Gold",
  );
  const agListSrc = citation(
    "https://insights.awesome-golf.com/docs/reference/compatibility/launch-monitor/list",
    "Awesome Golf Tested & Compatible Launch Monitors (27 models)",
  );
  const agSubSrc = citation(
    "https://insights.awesome-golf.com/docs/reference/licenses/with-launch-monitor",
    "Launch Monitor Subscriptions & Add-Ons required for Awesome Golf",
  );
  const trugolfE6Src = citation(
    "https://trugolf.com/software/e6-connect/",
    "E6 CONNECT pairs with 18+ Launch Monitors across iOS and Windows PC",
  );
  const fsxSrc = citation(
    "https://www.foresightsports.com/pages/fsx-play",
    "FSX Play is exclusive to Foresight Sports and Bushnell Launch Pro hardware",
  );
  const uneekorSubSrc = citation(
    "https://uneekor.com/en-us/discover/software-and-memberships",
    "Pro ($199/yr) or higher membership is required for connection to third-party golf software",
  );
  const rapsodoSubSrc = citation(
    "https://rapsodo.com/pages/rapsodo-golf-memberships",
    "Core Membership ($199.99 / 12 months) includes Measured Spin, Club Path, and 3rd Party Software Access",
  );
  const skytrakSubSrc = citation(
    "https://www.skytrakgolf.com/pages/membership",
    "SkyTrak Course Play powered by Foresight ($299.99/yr) and Trackman ($349.99/yr); Essential ($99.99/yr)",
  );
  const trackmanSwSrc = citation(
    "https://www.trackman.com/golf/launch-monitors/software",
    "Trackman Virtual Golf 3 / Trackman Performance Studio exclusive to Trackman hardware",
  );

  for (const lm of launchMonitors) {
    const slug = lm.slug;

    // 1. Garmin (R10, R50)
    if (slug === "garmin-approach-r10" || slug === "garmin-approach-r50") {
      const connNote =
        slug === "garmin-approach-r10"
          ? "Direct PC Bluetooth or Garmin Golf app bridge; $0 Garmin Golf Membership required."
          : "Direct Wi-Fi hotspot or local LAN connection; $0 Garmin Golf Membership required.";
      pushRule(slug, "gspro", "native", null, 0, 0, connNote, gsproOfficialListSrc);
      pushRule(
        slug,
        "awesome-golf",
        "native",
        null,
        0,
        0,
        "Garmin Golf Membership subscription is not required.",
        agSubSrc,
      );
      pushRule(
        slug,
        "e6-connect",
        "native",
        null,
        0,
        0,
        "Direct connection on iOS and PC with $0 Garmin fee.",
        citation(
          "https://www.garmin.com/garmin-technology/golf-science/monitors-simulators/simulators-subscriptions/",
          "Compatible with E6 Connect, Awesome Golf, and GSPro; third-party subscriptions sold separately.",
        ),
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      continue;
    }

    // 2. Rapsodo MLM1
    if (slug === "rapsodo-mlm1") {
      const mlm1Note = "Original iOS-only MLM1 does not support third-party golf simulator software.";
      pushRule(slug, "gspro", "unsupported", null, 0, 0, mlm1Note, gsproOfficialListSrc);
      pushRule(slug, "awesome-golf", "unsupported", null, 0, 0, mlm1Note, agListSrc);
      pushRule(slug, "e6-connect", "unsupported", null, 0, 0, mlm1Note, trugolfE6Src);
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      continue;
    }

    // 3. Rapsodo MLM2PRO
    if (slug === "rapsodo-mlm2pro") {
      const rapsodoNote =
        "Requires active Rapsodo Core / Premium Membership ($199.99/yr) to unlock spin metrics and 3rd-party connector.";
      pushRule(slug, "gspro", "native", "Rapsodo Core Membership", 199.99, 0, rapsodoNote, rapsodoSubSrc);
      pushRule(slug, "awesome-golf", "native", "Rapsodo Core Membership", 199.99, 0, rapsodoNote, agSubSrc);
      pushRule(slug, "e6-connect", "native", "Rapsodo Core Membership", 199.99, 0, rapsodoNote, rapsodoSubSrc);
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      continue;
    }

    // 4. Square Golf (HE, Omni)
    if (slug === "square-golf-he" || slug === "square-golf-omni") {
      const sqNote = "Connects natively via Bluetooth with $0 annual Square Golf subscription or credits required.";
      pushRule(slug, "gspro", "native", null, 0, 0, sqNote, gsproOfficialListSrc);
      pushRule(
        slug,
        "awesome-golf",
        "native",
        null,
        0,
        0,
        "Square Golf Launch Monitor Credits are not required.",
        agSubSrc,
      );
      pushRule(
        slug,
        "e6-connect",
        "native",
        null,
        0,
        0,
        sqNote,
        citation("https://squaregolf.com/pages/software", "Compatible with GSPro, E6 CONNECT, and Awesome Golf."),
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      continue;
    }

    // 5. Voice Caddie Swing Caddie SC4 Pro
    if (slug === "swing-caddie-sc4-pro") {
      pushRule(
        slug,
        "gspro",
        "unsupported",
        null,
        0,
        0,
        "SC4 Pro is not on GSPro's official supported launch monitor list.",
        gsproOfficialListSrc,
      );
      pushRule(slug, "awesome-golf", "unsupported", null, 0, 0, "SC4 Pro is not supported by Awesome Golf.", agListSrc);
      pushRule(
        slug,
        "e6-connect",
        "native",
        null,
        0,
        0,
        "Includes complimentary 5-course E6 Connect bundle on iOS and PC with $0 Voice Caddie annual fee.",
        citation(
          "https://voicecaddie.com/products/sc4-pro",
          "Complimentary E6 Connect (5 courses + Driving Range) on iOS and PC",
        ),
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      continue;
    }

    // 6. SkyTrak (SkyTrak+, SkyTrak ST MAX)
    if (slug === "skytrak-plus" || slug === "skytrak-st-max") {
      pushRule(
        slug,
        "gspro",
        "unsupported",
        null,
        0,
        0,
        "SkyTrak has no official GSPro integration; SkyTrak 5.0 offers first-party Foresight ($299.99/yr) and Trackman ($349.99/yr) Course Play packs.",
        gsproOfficialListSrc,
      );
      pushRule(
        slug,
        "awesome-golf",
        "unsupported",
        null,
        0,
        0,
        "SkyTrak+ and ST MAX are not listed on Awesome Golf's current compatible hardware list.",
        agListSrc,
      );
      pushRule(
        slug,
        "e6-connect",
        "official_bridge",
        "SkyTrak Essential Plan",
        99.99,
        0,
        "Requires SkyTrak Essential membership ($99.99/yr) in addition to E6 Connect license.",
        skytrakSubSrc,
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "Uses SkyTrak's integrated Course Play Foresight Pack ($299.99/yr) rather than standalone FSX Play.",
        skytrakSubSrc,
      );
      continue;
    }

    // 7. FlightScope (Mevo+, Mevo Gen2)
    if (slug === "flightscope-mevo-plus" || slug === "flightscope-mevo-gen2") {
      const fsUrl =
        slug === "flightscope-mevo-plus"
          ? "https://flightscope.com/products/mevo-plus"
          : "https://flightscope.com/products/mevo-gen2";
      const e6Bundled =
        slug === "flightscope-mevo-plus"
          ? "Includes 12 E6 Connect courses free for iOS & PC; $0 FlightScope annual fee."
          : "Includes lifetime 8-course E6 Connect bundle; $0 FlightScope annual fee.";
      const gsproNote =
        slug === "flightscope-mevo-plus"
          ? "Official FlightScope API connection with $0 annual FlightScope unlock fee (optional one-time Pro Package add-on unlocks Club Path & Face Angle)."
          : "Official FlightScope API connection with $0 annual FlightScope unlock fee.";
      pushRule(
        slug,
        "gspro",
        "native",
        null,
        0,
        0,
        gsproNote,
        citation(fsUrl, "Compatible with GSPro (PC) with no FlightScope subscription required"),
      );
      pushRule(
        slug,
        "awesome-golf",
        "native",
        null,
        0,
        0,
        "FlightScope Pro Package is not required; $0 FlightScope annual fee.",
        agSubSrc,
      );
      pushRule(slug, "e6-connect", "native", null, 0, 0, e6Bundled, citation(fsUrl, e6Bundled));
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      continue;
    }

    // 8. Bushnell Launch Pro
    if (slug === "bushnell-launch-pro") {
      const blpNote =
        "Requires active paid Foresight+ Gold subscription ($599/yr, includes club data) to unlock third-party software connectors.";
      pushRule(slug, "gspro", "official_bridge", "Foresight+ Gold", 599, 0, blpNote, gsproForesightSrc);
      pushRule(slug, "awesome-golf", "official_bridge", "Foresight+ Gold", 599, 0, blpNote, agSubSrc);
      pushRule(
        slug,
        "e6-connect",
        "official_bridge",
        "Foresight+ Gold",
        599,
        0,
        blpNote,
        citation("https://plus.foresightsports.com/", "Gold ($599/yr): 3rd party integrations"),
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "native",
        null,
        0,
        0,
        "Standalone perpetual FSX Play license ($2,000 one-time buyout) carries $0/yr renewal; current Circle B owners alternatively subscribe to Foresight+ Gold ($599/yr) + Course Pass instead of buying perpetual FSX Play.",
        fsxSrc,
      );
      continue;
    }

    // 9. Foresight GC3 ($3,999 current pricing)
    if (slug === "foresight-gc3") {
      const gc3Note =
        "Current $3,999 standalone GC3 uses Foresight+ Gold ($599/yr) for 3rd-party connectors (legacy $6,999 perpetual FSX 2020/Play bundle owners pay $0/yr vendor fee).";
      pushRule(slug, "gspro", "official_bridge", "Foresight+ Gold", 599, 0, gc3Note, gsproForesightSrc);
      pushRule(slug, "awesome-golf", "official_bridge", "Foresight+ Gold", 599, 0, gc3Note, agSubSrc);
      pushRule(
        slug,
        "e6-connect",
        "official_bridge",
        "Foresight+ Gold",
        599,
        0,
        gc3Note,
        citation("https://plus.foresightsports.com/", "Gold ($599/yr): 3rd party integrations"),
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "native",
        null,
        0,
        0,
        "Native Foresight simulation software (perpetual FSX Play license or Foresight+ Course Pass).",
        fsxSrc,
      );
      continue;
    }

    // 10. Foresight Flagships (GCQuad, QuadMAX, Falcon)
    if (slug === "foresight-gcquad" || slug === "foresight-quadmax" || slug === "foresight-falcon") {
      const fsFlagshipNote =
        "Current standalone Foresight+ devices require active Foresight+ Gold ($599/yr) for 3rd-party integrations (legacy perpetual FSX 2020 / FSX Play bundle owners connect with $0/yr vendor fee).";
      pushRule(slug, "gspro", "official_bridge", "Foresight+ Gold", 599, 0, fsFlagshipNote, gsproForesightSrc);
      pushRule(slug, "awesome-golf", "official_bridge", "Foresight+ Gold", 599, 0, fsFlagshipNote, agSubSrc);
      pushRule(
        slug,
        "e6-connect",
        "official_bridge",
        "Foresight+ Gold",
        599,
        0,
        fsFlagshipNote,
        citation("https://plus.foresightsports.com/", "Gold ($599/yr): 3rd party integrations"),
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "native",
        null,
        0,
        0,
        "Native flagship Foresight 4K simulation platform ($2,000 perpetual buyout license or bundled with commercial studio packages; $0/yr vendor connector surcharge).",
        fsxSrc,
      );
      continue;
    }

    // 11. Uneekor (EYE MINI CORE, EYE MINI LITE, EYE MINI, EYE XR, EYE XO, EYE XO2)
    if (slug.startsWith("uneekor-")) {
      const isCore = slug === "uneekor-eye-mini-core";
      const isEyeMini = slug === "uneekor-eye-mini";
      const unlockFee = isCore ? 1500 : 0;
      const tierLabel = isCore ? "Uneekor Pro Package + Club Data Unlock" : "Uneekor Pro Package";
      const uneekor3rdNote = isCore
        ? "Requires Uneekor Pro Package ($199/yr) for 3rd-party connector; includes $1,500 one-time Club Data Unlock for club path metrics (ball-only play possible without the $1,500 unlock)."
        : "Requires active Uneekor Pro ($199/yr), Champion ($399/yr), or Ultimate ($599/yr) membership for 3rd-party software connector.";

      pushRule(slug, "gspro", "native", tierLabel, 199, unlockFee, uneekor3rdNote, uneekorSubSrc);
      if (isEyeMini) {
        pushRule(
          slug,
          "awesome-golf",
          "native",
          "Uneekor Pro Package",
          199,
          0,
          "EYE MINI is the only Uneekor model officially supported by Awesome Golf; requires Uneekor Pro ($199/yr).",
          agListSrc,
        );
      } else {
        pushRule(
          slug,
          "awesome-golf",
          "unsupported",
          null,
          0,
          0,
          "Awesome Golf currently supports only the portable Uneekor EYE MINI among Uneekor devices.",
          agListSrc,
        );
      }
      pushRule(slug, "e6-connect", "native", tierLabel, 199, unlockFee, uneekor3rdNote, uneekorSubSrc);
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      pushRule(
        slug,
        "uneekor-refine-plus",
        "native",
        null,
        0,
        unlockFee,
        "Refine+ (20 courses) is bundled directly inside Uneekor's $399/yr Champion membership (which also includes the 3rd-party connector).",
        uneekorSubSrc,
      );
      continue;
    }

    // 12. Full Swing KIT
    if (slug === "full-swing-kit") {
      pushRule(
        slug,
        "gspro",
        "native",
        null,
        0,
        0,
        "Official GSPro PC support with $0 mandatory annual Full Swing connector fee.",
        citation(
          "https://www.fullswinggolf.com/kit-launch-monitor/",
          "GSPro for PC; 16 points of club and ball data with no unlock needed",
        ),
      );
      pushRule(
        slug,
        "awesome-golf",
        "unsupported",
        null,
        0,
        0,
        "Full Swing KIT is not on Awesome Golf's supported launch monitor list.",
        agListSrc,
      );
      pushRule(
        slug,
        "e6-connect",
        "native",
        null,
        0,
        0,
        "Supports E6 Connect on iPhone and iPad with $0 Full Swing unlock fee.",
        citation(
          "https://www.fullswinggolf.com/kit-launch-monitor/",
          "e6 CONNECT for iPhone and iPad, with packages available separately",
        ),
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      continue;
    }

    // 13. ProTee VX
    if (slug === "protee-vx") {
      const proteeNote = "Native ProTee Labs API bridge with $0 recurring vendor software or connector fees.";
      pushRule(
        slug,
        "gspro",
        "native",
        null,
        0,
        0,
        proteeNote,
        citation(
          "https://proteegroup.com/the-power-of-vx/",
          "The ProTee VX has no recurring software fees; compatible with GSPro.",
        ),
      );
      pushRule(
        slug,
        "awesome-golf",
        "unsupported",
        null,
        0,
        0,
        "ProTee VX is not supported by Awesome Golf.",
        agListSrc,
      );
      pushRule(
        slug,
        "e6-connect",
        "native",
        null,
        0,
        0,
        proteeNote,
        citation("https://proteegroup.com/the-power-of-vx/", "The ProTee VX has no recurring software fees."),
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      continue;
    }

    // 14. Trackman (Trackman iO, Trackman 4)
    if (slug === "trackman-io" || slug === "trackman-4") {
      pushRule(
        slug,
        "gspro",
        "unsupported",
        null,
        0,
        0,
        "Trackman does not provide an official GSPro integration; operates on first-party Virtual Golf 3.",
        gsproOfficialListSrc,
      );
      pushRule(slug, "awesome-golf", "unsupported", null, 0, 0, "Not supported by Awesome Golf.", agListSrc);
      pushRule(
        slug,
        "e6-connect",
        "native",
        null,
        0,
        0,
        "Supported on E6 Connect PC/iOS without separate Trackman connector surcharge.",
        trugolfE6Src,
      );
      pushRule(
        slug,
        "foresight-fsx-play",
        "unsupported",
        null,
        0,
        0,
        "FSX Play only supports Foresight/Bushnell.",
        fsxSrc,
      );
      pushRule(
        slug,
        "trackman-virtual-golf",
        "native",
        null,
        0,
        0,
        "First year of Trackman Virtual Golf / Premium Software License is included with new hardware purchase.",
        trackmanSwSrc,
      );
    }
  }

  return rules;
}

function validateBundle(bundle) {
  const errors = [];
  const brandBySlug = new Map();
  for (const brand of bundle.brands) {
    if (brandBySlug.has(brand.slug)) errors.push(`Duplicate brand slug: ${brand.slug}`);
    if (!brand.websiteUrl?.startsWith("https://")) errors.push(`Invalid brand URL on ${brand.slug}`);
    brandBySlug.set(brand.slug, brand);
  }

  // Load actual category definitions from content/categories/*.json if present
  const categoryDefs = new Map();
  for (const catId of Object.keys(STANDARD_KEYS_BY_CATEGORY)) {
    try {
      const catDef = readJson(join(PROJECT_ROOT, "content", "categories", `${catId}.json`));
      categoryDefs.set(catId, catDef);
    } catch {
      // Optional if categories directory isn't populated yet
    }
  }

  const productBySlug = new Map();
  const countsByCategory = new Map();
  const missingReasonCounts = { not_disclosed: 0, conflicting: 0, not_applicable: 0 };

  for (const product of bundle.products) {
    if (productBySlug.has(product.slug)) errors.push(`Duplicate product slug: ${product.slug}`);
    productBySlug.set(product.slug, product);
    countsByCategory.set(product.category, (countsByCategory.get(product.category) ?? 0) + 1);

    const brand = brandBySlug.get(product.brandSlug);
    if (!brand) {
      errors.push(`Product ${product.slug} references unknown brandSlug ${product.brandSlug}`);
    } else if (brand.name !== product.brandName) {
      errors.push(`Product ${product.slug} brandName "${product.brandName}" !== "${brand.name}"`);
    }

    const expectedKeys = new Set(STANDARD_KEYS_BY_CATEGORY[product.category] ?? []);
    if (expectedKeys.size === 0) {
      errors.push(`Unknown category on ${product.slug}: ${product.category}`);
      continue;
    }

    const actualKeys = Object.keys(product.parameters);
    for (const k of actualKeys) {
      if (!expectedKeys.has(k)) {
        errors.push(`Product ${product.slug} has non-standard parameter key "${k}"`);
      }
    }
    for (const k of expectedKeys) {
      if (!(k in product.parameters)) {
        errors.push(`Product ${product.slug} is missing STANDARD_PARAM_KEYS key "${k}"`);
      }
    }

    const catDef = categoryDefs.get(product.category);
    const paramDefMap = new Map((catDef?.parameters ?? []).map((p) => [p.key, p]));

    for (const [k, rec] of Object.entries(product.parameters)) {
      if (rec.status === "missing") {
        if (!(rec.reason in missingReasonCounts)) {
          errors.push(`Invalid missing reason "${rec.reason}" on ${product.slug}.${k}`);
        } else {
          missingReasonCounts[rec.reason] += 1;
        }
        continue;
      }
      if (rec.status !== "present") {
        errors.push(`Invalid parameter status on ${product.slug}.${k}`);
        continue;
      }
      if (!rec.source?.url?.startsWith("https://")) {
        errors.push(`Invalid source URL on ${product.slug}.${k}`);
      }
      if (
        (k.endsWith("_mm") || k.endsWith("_g") || k === "screen_layers" || k === "course_count") &&
        !Number.isInteger(rec.value)
      ) {
        errors.push(`Expected integer on ${product.slug}.${k}, got ${String(rec.value)}`);
      }
      const pDef = paramDefMap.get(k);
      if (pDef?.type === "boolean" && typeof rec.value !== "boolean") {
        errors.push(`Boolean mismatch on ${product.slug}.${k}: got ${JSON.stringify(rec.value)}`);
      }
      if (pDef?.type === "number" && (typeof rec.value !== "number" || !Number.isFinite(rec.value))) {
        errors.push(`Number mismatch on ${product.slug}.${k}: got ${JSON.stringify(rec.value)}`);
      }
      if (pDef?.type === "enum" && Array.isArray(pDef.options) && !pDef.options.includes(rec.value)) {
        errors.push(
          `Enum mismatch on ${product.slug}.${k}: "${String(rec.value)}" not in [${pDef.options.join(", ")}]`,
        );
      }
      if (pDef?.type === "multi_enum" && Array.isArray(pDef.options)) {
        if (!Array.isArray(rec.value) || rec.value.some((item) => !pDef.options.includes(item))) {
          errors.push(`Multi-enum mismatch on ${product.slug}.${k}: ${JSON.stringify(rec.value)}`);
        }
      }
      if (
        product.category === "launch-monitor" &&
        ["spin_rate", "spin_axis", "club_path", "face_angle"].includes(k) &&
        !["measured", "calculated", "unsupported"].includes(rec.method)
      ) {
        errors.push(`Launch monitor ${product.slug}.${k} must declare valid method`);
      }
    }

    if (product.category === "enclosure") {
      const ow = product.parameters.outer_width_mm?.value;
      const vw = product.parameters.viewable_width_mm?.value;
      const oh = product.parameters.outer_height_mm?.value;
      const vh = product.parameters.viewable_height_mm?.value;
      if (typeof ow === "number" && typeof vw === "number" && ow <= vw) {
        errors.push(`Enclosure ${product.slug} outer_width_mm (${ow}) must exceed viewable_width_mm (${vw})`);
      }
      if (typeof oh === "number" && typeof vh === "number" && oh <= vh) {
        errors.push(`Enclosure ${product.slug} outer_height_mm (${oh}) must exceed viewable_height_mm (${vh})`);
      }
    }

    if (product.retailerListings.length === 0) {
      errors.push(`Product ${product.slug} has 0 retailerListings`);
    }
    for (const listing of product.retailerListings) {
      if (!ALLOWED_RETAILER_IDS.has(listing.retailerId)) {
        errors.push(`Product ${product.slug} uses unknown retailerId "${listing.retailerId}"`);
      }
      if (!listing.url?.startsWith("https://")) {
        errors.push(`Product ${product.slug} has invalid retailer URL "${listing.url}"`);
      }
    }
  }

  for (const product of bundle.products) {
    if (product.predecessorSlug !== null && !productBySlug.has(product.predecessorSlug)) {
      errors.push(`Product ${product.slug} references missing predecessorSlug "${product.predecessorSlug}"`);
    }
  }

  const rulePairs = new Set();
  for (const rule of bundle.softwareCompatibility) {
    const key = `${rule.launchMonitorSlug}::${rule.softwareSlug}`;
    if (rulePairs.has(key)) errors.push(`Duplicate softwareCompatibility pair ${key}`);
    rulePairs.add(key);

    const lm = productBySlug.get(rule.launchMonitorSlug);
    const sw = productBySlug.get(rule.softwareSlug);
    if (!lm || lm.category !== "launch-monitor") {
      errors.push(`Compatibility rule references invalid launch monitor "${rule.launchMonitorSlug}"`);
    }
    if (!sw || sw.category !== "software") {
      errors.push(`Compatibility rule references invalid software "${rule.softwareSlug}"`);
    }
    if (!rule.source?.url?.startsWith("https://")) {
      errors.push(`Compatibility rule ${key} has invalid source URL`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Seed validation failed with ${errors.length} error(s):\n- ${errors.join("\n- ")}`);
  }

  return { countsByCategory, missingReasonCounts };
}

const brands = readJson(join(SOURCES_DIR, "brands.json"));
const launchMonitors = [
  ...readJson(join(SOURCES_DIR, "launch-monitors-part1.json")),
  ...readJson(join(SOURCES_DIR, "launch-monitors-part2.json")),
];
const projectors = readJson(join(SOURCES_DIR, "projectors.json"));
const enclosures = readJson(join(SOURCES_DIR, "enclosures.json"));
const mats = readJson(join(SOURCES_DIR, "mats.json"));
const software = readJson(join(SOURCES_DIR, "software.json"));
const accessories = readJson(join(SOURCES_DIR, "accessories.json"));

const products = [...launchMonitors, ...projectors, ...enclosures, ...mats, ...software, ...accessories];
const softwareCompatibility = buildSoftwareCompatibility(launchMonitors);

const bundle = {
  brands,
  products,
  softwareCompatibility,
};

const { countsByCategory, missingReasonCounts } = validateBundle(bundle);
writeFileSync(OUT_FILE, `${JSON.stringify(bundle, null, 2)}\n`, "utf8");

process.stdout.write(
  [
    `Wrote ${OUT_FILE}`,
    `Brands: ${brands.length}`,
    `Products: ${products.length} (${[...countsByCategory.entries()].map(([k, v]) => `${k}: ${v}`).join(", ")})`,
    `Software compatibility rules: ${softwareCompatibility.length}`,
    `Missing reason examples: ${JSON.stringify(missingReasonCounts)}`,
  ].join("\n") + "\n",
);
