// 把 apps/site/src/data/catalog.json 里每款产品的主图拼成网格总览图，供主会话逐格审验白底合规性（剔除车库实景照、局部特写或错图）。
// 先运行 pnpm wiki export，再运行本脚本。
//
// 用法：node .claude/skills/wiki-collect/tools/image-sheet.mjs [--category launch-monitor] [--out <输出目录>] [--all]

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const sharp = createRequire(join(PROJECT_ROOT, "packages", "build", "package.json"))("sharp");
const CATALOG_JSON_PATH = join(PROJECT_ROOT, "apps", "site", "src", "data", "catalog.json");

const CELL = 160;
const LABEL = 30;
const COLUMNS = 8;
const PER_SHEET = 48;
const GALLERY_COLUMNS = 6;
const GALLERY_ROWS_PER_SHEET = 12;

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function loadProducts(categoryFilter) {
  if (!existsSync(CATALOG_JSON_PATH)) {
    throw new Error(`未找到导出的站点数据包 ${CATALOG_JSON_PATH}，请先运行 pnpm wiki export`);
  }
  const bundle = JSON.parse(readFileSync(CATALOG_JSON_PATH, "utf8"));
  const allProducts = Array.isArray(bundle.products) ? bundle.products : [];
  return categoryFilter ? allProducts.filter((item) => item.category === categoryFilter) : allProducts;
}

async function tile(publicPath) {
  const relativeAsset = publicPath.replace(/^\/+/, "");
  const fullPath = join(PROJECT_ROOT, "apps", "site", "public", relativeAsset);
  return sharp(fullPath)
    .resize(CELL - 8, CELL - 8, { fit: "contain", background: "#ffffff" })
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer();
}

function label(text, left, top) {
  return {
    input: Buffer.from(
      `<svg width="${String(CELL)}" height="${String(LABEL)}"><text x="3" y="18" font-size="11" font-family="Arial">${escapeXml(text.slice(0, 26))}</text></svg>`,
    ),
    left,
    top,
  };
}

async function writeSheet(file, columns, rows, parts) {
  await sharp({
    create: {
      width: columns * CELL,
      height: Math.max(1, rows) * (CELL + LABEL),
      channels: 3,
      background: "#eeeeee",
    },
  })
    .composite(parts)
    .png()
    .toFile(file);
  process.stdout.write(`${file}\n`);
}

async function mainImageSheets(products, out) {
  for (let start = 0; start < products.length; start += PER_SHEET) {
    const chunk = products.slice(start, start + PER_SHEET);
    const parts = [];
    for (const [offset, product] of chunk.entries()) {
      const left = (offset % COLUMNS) * CELL;
      const top = Math.floor(offset / COLUMNS) * (CELL + LABEL);
      const firstImage = Array.isArray(product.images) ? product.images[0] : undefined;
      if (firstImage?.publicPath) {
        parts.push({ input: await tile(firstImage.publicPath), left: left + 4, top: top + 4 });
      }
      parts.push(label(`${String(start + offset + 1)}. ${product.slug}`, left, top + CELL));
    }
    const rows = Math.ceil(chunk.length / COLUMNS);
    await writeSheet(join(out, `products-${String(start / PER_SHEET)}.png`), COLUMNS, rows, parts);
  }
}

async function gallerySheets(products, out) {
  for (let start = 0; start < products.length; start += GALLERY_ROWS_PER_SHEET) {
    const chunk = products.slice(start, start + GALLERY_ROWS_PER_SHEET);
    const parts = [];
    for (const [row, product] of chunk.entries()) {
      const top = row * (CELL + LABEL);
      const images = (Array.isArray(product.images) ? product.images : []).slice(0, GALLERY_COLUMNS);
      for (const [column, image] of images.entries()) {
        if (image.publicPath) {
          parts.push({ input: await tile(image.publicPath), left: column * CELL + 4, top: top + 4 });
        }
        const text = column === 0 ? `${String(start + row + 1)}. ${product.slug}` : `#${String(column + 1)}`;
        parts.push(label(text, column * CELL, top + CELL));
      }
      if (images.length === 0) {
        parts.push(label(`${String(start + row + 1)}. ${product.slug} (no image)`, 0, top + CELL));
      }
    }
    await writeSheet(
      join(out, `gallery-${String(start / GALLERY_ROWS_PER_SHEET)}.png`),
      GALLERY_COLUMNS,
      chunk.length,
      parts,
    );
  }
}

async function main() {
  const category = option("category", undefined);
  const out = resolve(option("out", join(PROJECT_ROOT, ".fleet", "image-sheets")));
  mkdirSync(out, { recursive: true });
  const products = loadProducts(category);
  if (products.length === 0) {
    process.stdout.write("当前筛选范围内暂无产品记录。\n");
    return;
  }
  if (process.argv.includes("--all")) {
    await gallerySheets(products, out);
  } else {
    await mainImageSheets(products, out);
  }
}

main().catch((error) => {
  const msg = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${msg}\n`);
  process.exitCode = 1;
});
