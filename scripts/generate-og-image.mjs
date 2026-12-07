import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(SCRIPT_DIR, "../apps/site/public/og-default.png");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1E293B" stroke-width="1"/>
    </pattern>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B1220"/>
      <stop offset="100%" stop-color="#111C2E"/>
    </linearGradient>
    <linearGradient id="coneGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#22C55E" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0.06"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bgGrad)"/>
  <rect width="1200" height="630" fill="url(#grid)" opacity="0.65"/>

  <g transform="translate(760, 105)" opacity="0.92">
    <rect x="0" y="0" width="365" height="420" rx="18" fill="#0F172A" stroke="#334155" stroke-width="2"/>
    <text x="24" y="38" fill="#94A3B8" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="1.5">2D ROOM &amp; OPTICS BLUEPRINT</text>
    <rect x="34" y="64" width="297" height="292" fill="#0B1220" stroke="#E2E8F0" stroke-width="2.5"/>
    <line x1="62" y1="90" x2="303" y2="90" stroke="#22C55E" stroke-width="5" stroke-linecap="round"/>
    <polygon points="182,250 62,90 303,90" fill="url(#coneGrad)" stroke="#38BDF8" stroke-width="1.5" stroke-dasharray="6,4"/>
    <ellipse cx="205" cy="240" rx="86" ry="74" fill="#22C55E" fill-opacity="0.12" stroke="#22C55E" stroke-width="2" stroke-dasharray="6,5"/>
    <rect x="145" y="212" width="118" height="58" rx="6" fill="#15803D" fill-opacity="0.35" stroke="#22C55E" stroke-width="1.5"/>
    <circle cx="208" cy="241" r="6" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/>
    <line x1="182" y1="241" x2="200" y2="241" stroke="#F59E0B" stroke-width="2.5"/>
    <circle cx="182" cy="250" r="5" fill="#38BDF8"/>
    <text x="34" y="392" fill="#22C55E" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700">10' W x 16' D x 9.5' H  ·  ALL CHECKS CLEAR</text>
  </g>

  <g transform="translate(76, 108)">
    <rect x="0" y="0" width="54" height="54" rx="14" fill="#15803D"/>
    <path d="M18 41 V13" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M18 13 L38 20 L18 28 Z" fill="#FFFFFF" fill-opacity="0.35" stroke="#FFFFFF" stroke-width="2.8" stroke-linejoin="round"/>
    <ellipse cx="25" cy="41" rx="12" ry="3.2" fill="none" stroke="#FFFFFF" stroke-width="2.5"/>

    <text x="72" y="38" fill="#F8FAFC" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="800" letter-spacing="-0.5">GolfSimWiki</text>

    <text x="0" y="138" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="52" font-weight="800">Indoor Golf Hardware</text>
    <text x="0" y="202" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="52" font-weight="800">Specs &amp; Room Planner</text>

    <text x="0" y="264" fill="#CBD5E1" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="400">Millimeter-accurate garage swing offset, shadow-free</text>
    <text x="0" y="298" fill="#CBD5E1" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="400">projector optics, and transparent 3-Year True Cost.</text>

    <g transform="translate(0, 344)">
      <rect x="0" y="0" width="194" height="44" rx="22" fill="#15803D" fill-opacity="0.24" stroke="#22C55E" stroke-width="1.5"/>
      <text x="97" y="28" text-anchor="middle" fill="#86EFAC" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700">63 Verified Models</text>

      <rect x="210" y="0" width="204" height="44" rx="22" fill="#15803D" fill-opacity="0.24" stroke="#22C55E" stroke-width="1.5"/>
      <text x="312" y="28" text-anchor="middle" fill="#86EFAC" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700">2D Garage Blueprint</text>

      <rect x="430" y="0" width="190" height="44" rx="22" fill="#15803D" fill-opacity="0.24" stroke="#22C55E" stroke-width="1.5"/>
      <text x="525" y="28" text-anchor="middle" fill="#86EFAC" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700">3-Year True Cost</text>
    </g>

    <text x="0" y="454" fill="#94A3B8" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="600">golfsimwiki.com  ·  Neutral Specs · Official Citations · Open Data</text>
  </g>
</svg>`;

await mkdir(dirname(OUT_PATH), { recursive: true });
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(OUT_PATH);
process.stdout.write(`Generated OpenGraph image: ${OUT_PATH}\n`);
