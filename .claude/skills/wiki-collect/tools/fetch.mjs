// GolfSimWiki 单页抓取与图片下载工具：存档原网页与纯文本到 evidence/，支持 Shopify JSON、r.jina.ai 防 429 转取与白底图尺寸核验。
//
// 用法：
//   node .claude/skills/wiki-collect/tools/fetch.mjs <网址> --out <产品目录> [--find ceiling,width,spin] [--jina]
//   node .claude/skills/wiki-collect/tools/fetch.mjs <图片网址> --out <产品目录> --image [--name 1]

import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const sharp = createRequire(join(PROJECT_ROOT, "packages", "build", "package.json"))("sharp");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const TIMEOUT_MS = 30_000;
const RETRY_DELAYS_MS = [2_000, 5_000];

function parseArgs(argv) {
  const options = {
    url: undefined,
    out: undefined,
    image: false,
    jina: false,
    name: undefined,
    find: [],
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--image") options.image = true;
    else if (arg === "--jina") options.jina = true;
    else if (arg === "--out") {
      index += 1;
      options.out = argv[index];
    } else if (arg === "--name") {
      index += 1;
      options.name = argv[index];
    } else if (arg === "--find") {
      index += 1;
      options.find = (argv[index] ?? "")
        .split(",")
        .map((word) => word.trim().toLowerCase())
        .filter(Boolean);
    } else if (options.url === undefined) {
      options.url = arg;
    } else {
      throw new Error(`不认识的参数：${String(arg)}`);
    }
  }
  if (options.url === undefined || options.out === undefined) {
    throw new Error(
      "用法：node fetch.mjs <网址> --out <文件夹> [--jina] [--image] [--name 名字] [--find 关键词,关键词]",
    );
  }
  return options;
}

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

async function download(url, accept) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          "user-agent": USER_AGENT,
          accept,
          "accept-language": "en-US,en;q=0.9",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      const body = Buffer.from(await response.arrayBuffer());
      return {
        finalUrl: response.url,
        status: response.status,
        type: response.headers.get("content-type") ?? "",
        body,
      };
    } catch (error) {
      if (attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`取不到 ${url}：${msg}`);
    }
  }
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
}

function evidenceName(url, extension) {
  const { hostname, pathname } = new URL(url);
  const pathPart =
    pathname
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "index";
  const base = `${timestamp()}-${hostname.replace(/^www\./, "")}-${pathPart}`.slice(0, 72);
  return `${base}.${extension}`;
}

function extensionFor(type, url) {
  if (type.includes("pdf")) return "pdf";
  if (type.includes("json")) return "json";
  if (type.includes("html")) return "html";
  if (type.includes("xml")) return "xml";
  const fromUrl = extname(new URL(url).pathname).slice(1).toLowerCase();
  return fromUrl || "txt";
}

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  times: "×",
  deg: "°",
  reg: "®",
  trade: "™",
  hellip: "…",
};

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === "#") {
      const value = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<\/(td|th)>/gi, " | ")
      .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article|\/dt|\/dd|\/table)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "" && line !== "|")
    .join("\n");
}

function absolute(url, base) {
  try {
    return new URL(url.startsWith("//") ? `https:${url}` : url, base).href;
  } catch {
    return null;
  }
}

function productsFromJsonLd(html) {
  const found = [];
  const visit = (node) => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const type = [node["@type"]].flat().join(",");
    if (/Product/.test(type)) found.push(node);
    for (const value of Object.values(node)) {
      if (typeof value === "object") visit(value);
    }
  };
  for (const match of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(match[1]));
    } catch {
      // Skip malformed JSON-LD blocks
    }
  }
  return found.map((product) => ({
    name: product.name,
    sku: product.sku ?? product.mpn,
    brand: typeof product.brand === "object" ? product.brand?.name : product.brand,
    offers: [product.offers]
      .flat()
      .filter(Boolean)
      .map((offer) => ({
        price: offer?.price,
        priceCurrency: offer?.priceCurrency,
        availability: offer?.availability,
      })),
    images: [product.image]
      .flat()
      .filter(Boolean)
      .map((img) => (typeof img === "object" ? img.url : img)),
  }));
}

function pageExtras(html, base) {
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const ogImage = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i.exec(html)?.[1];
  const images = new Set(ogImage ? [absolute(decodeEntities(ogImage), base)] : []);
  for (const match of html.matchAll(/<img\b[^>]*?(?:data-src|src)=["']([^"']+)["']/gi)) {
    const url = absolute(decodeEntities(match[1]), base);
    if (url && /\.(jpe?g|png|webp|avif)(\?|$)/i.test(url) && !/logo|icon|sprite|badge|flag|payment/i.test(url)) {
      images.add(url);
    }
  }
  const pdfs = new Set();
  for (const match of html.matchAll(/href=["']([^"']+\.pdf(?:\?[^"']*)?)["']/gi)) {
    pdfs.add(absolute(decodeEntities(match[1]), base));
  }
  return {
    title,
    images: [...images].filter(Boolean).slice(0, 20),
    pdfs: [...pdfs].filter(Boolean).slice(0, 10),
  };
}

async function shopifyProduct(html, finalUrl, evidenceDirectory) {
  const handle = /\/products\/([^/?#]+)/.exec(new URL(finalUrl).pathname)?.[1];
  if (!handle || !/cdn\.shopify\.com|Shopify\.shop|shopify-section/i.test(html)) return null;
  const url = `${new URL(finalUrl).origin}/products/${handle}.js`;
  const result = await download(url, "application/json");
  if (result.status !== 200) return null;
  const file = join(evidenceDirectory, evidenceName(url, "json"));
  writeFileSync(file, result.body);
  const data = JSON.parse(result.body.toString("utf8"));
  return {
    url,
    file,
    title: data.title,
    vendor: data.vendor,
    variants: (data.variants ?? []).map((variant) => ({
      title: variant.title,
      sku: variant.sku,
      priceUsd: typeof variant.price === "number" ? variant.price / 100 : variant.price,
      available: variant.available,
    })),
    images: (data.images ?? []).map((image) => absolute(image, url)).slice(0, 12),
    descriptionText: htmlToText(data.description ?? ""),
  };
}

function findLines(text, words) {
  if (words.length === 0) return [];
  const lines = text.split("\n");
  return lines
    .flatMap((line, index) =>
      words.some((word) => line.toLowerCase().includes(word)) ? [`${String(index + 1)}: ${line.slice(0, 300)}`] : [],
    )
    .slice(0, 60);
}

async function fetchViaJina(targetUrl, evidenceDirectory, findWords) {
  const jinaUrl = `https://r.jina.ai/${targetUrl}`;
  const result = await download(jinaUrl, "text/plain,text/markdown;q=0.9,*/*;q=0.8");
  const text = result.body.toString("utf8");
  const textFile = join(evidenceDirectory, evidenceName(targetUrl, "jina.txt"));
  writeFileSync(textFile, `${targetUrl}\n(via r.jina.ai)\n\n${text}\n`);
  const titleLine = /^Title:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? "";
  const hits = findLines(text, findWords);

  const report = [
    `状态 ${String(result.status)}  ${targetUrl}（经 r.jina.ai 转取，请保持同站点 >= 20s 间隔）`,
    `标题：${titleLine || "（无）"}`,
    `纯文字存档：${textFile}（${String(text.length)} 字）`,
  ];
  if (result.status >= 400) {
    report.push("⚠ r.jina.ai 转取失败，请勿将该页作为来源，换官方手册或授权渠道页，或记入 BLOCKED。");
  }
  if (findWords.length > 0) {
    report.push("", `关键词命中（${findWords.join("、")}）：`, ...(hits.length > 0 ? hits : ["（没有命中）"]));
  }
  report.push(
    "",
    "GolfSimWiki 来源写法（注意：url 必须保持原站 https:// 网址，严禁写入 r.jina.ai）：",
    JSON.stringify({
      url: targetUrl,
      kind: "official",
      checkedAt: new Date().toISOString().slice(0, 10),
      excerpt: "Replace with verbatim English quote from archived text",
    }),
  );
  return report.join("\n");
}

async function fetchPage(options) {
  const evidenceDirectory = join(options.out, "evidence");
  mkdirSync(evidenceDirectory, { recursive: true });

  if (options.jina) {
    return fetchViaJina(options.url, evidenceDirectory, options.find);
  }

  const result = await download(
    options.url,
    "text/html,application/xhtml+xml,application/json,application/pdf;q=0.9,*/*;q=0.8",
  );
  const extension = extensionFor(result.type, result.finalUrl);
  const rawFile = join(evidenceDirectory, evidenceName(result.finalUrl, extension));
  writeFileSync(rawFile, result.body);

  if (result.status === 429 || result.status === 403) {
    return [
      `状态 ${String(result.status)}  ${result.finalUrl}`,
      "⚠ 触发站点限流或拦截！请间隔 20 秒后改加 --jina 参数通过 r.jina.ai 转取正文：",
      `  node .claude/skills/wiki-collect/tools/fetch.mjs "${options.url}" --out "${options.out}" --jina`,
    ].join("\n");
  }

  let text = "";
  let extras = { title: "", images: [], pdfs: [] };
  let products = [];
  let shopify = null;

  if (extension === "pdf") {
    return fetchViaJina(result.finalUrl, evidenceDirectory, options.find);
  } else if (extension === "json") {
    text = JSON.stringify(JSON.parse(result.body.toString("utf8")), null, 2);
  } else {
    const html = result.body.toString("utf8");
    text = htmlToText(html);
    extras = pageExtras(html, result.finalUrl);
    products = productsFromJsonLd(html);
    shopify = await shopifyProduct(html, result.finalUrl, evidenceDirectory).catch(() => null);
  }

  const textFile = `${rawFile.slice(0, -(extension.length + 1))}${extension === "txt" ? ".text" : ""}.txt`;
  writeFileSync(textFile, `${result.finalUrl}\n\n${text}\n`);

  const report = [
    `状态 ${String(result.status)}  ${result.finalUrl}`,
    `标题：${extras.title || "（无）"}`,
    `原文：${rawFile}`,
    `纯文字：${textFile}（${String(text.length)} 字）`,
  ];
  if (result.status >= 400) {
    report.push("⚠ 页面返回错误状态码，请勿用作来源，改换其他官方页面或记入 BLOCKED。");
  }
  if (products.length > 0) {
    report.push("", "页面 JSON-LD 产品结构化数据（注意核查货币必须为 USD）：", JSON.stringify(products, null, 2));
  }
  if (shopify) {
    report.push("", `Shopify 产品数据：${shopify.url}（存档 ${shopify.file}）`);
    report.push(
      JSON.stringify(
        { title: shopify.title, vendor: shopify.vendor, variants: shopify.variants, images: shopify.images },
        null,
        2,
      ),
    );
    report.push("注意：Shopify variants 里的重量属于物流包裹毛重，禁止用作发射监测仪裸机 weight_g。");
  }
  if (extras.images.length > 0) report.push("", "候选商品图地址：", ...extras.images);
  if (extras.pdfs.length > 0) report.push("", "页面发现的说明书 / 规格表 PDF：", ...extras.pdfs);

  const hits = findLines(text, options.find);
  if (options.find.length > 0) {
    report.push("", `关键词命中（${options.find.join("、")}）：`, ...(hits.length > 0 ? hits : ["（没有命中）"]));
  }
  report.push(
    "",
    "GolfSimWiki 来源写法（kind 按来源选 official / manual / retailer / review）：",
    JSON.stringify({
      url: result.finalUrl,
      kind: "official",
      checkedAt: new Date().toISOString().slice(0, 10),
      excerpt: "Replace with verbatim English quote from page",
    }),
  );
  return report.join("\n");
}

async function fetchImage(options) {
  const directory = join(options.out, "images");
  mkdirSync(directory, { recursive: true });
  const result = await download(options.url, "image/webp,image/png,image/jpeg,image/avif;q=0.8,*/*;q=0.5");
  if (result.status !== 200) throw new Error(`图片下载失败：HTTP ${String(result.status)}`);
  const metadata = await sharp(result.body)
    .metadata()
    .catch(() => null);
  const resolvedFormat = metadata?.format === "heif" && metadata?.compression === "av1" ? "avif" : metadata?.format;
  if (metadata === null || !["jpeg", "png", "webp", "avif"].includes(resolvedFormat ?? "")) {
    throw new Error(`目标文件无法作为栅格商品图打开（Content-Type: ${result.type || "unknown"}）`);
  }
  const extension = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif" }[resolvedFormat];
  const fallbackBase =
    (new URL(result.finalUrl).pathname.split("/").pop() ?? "1").replace(/\.[a-z0-9]+$/i, "").slice(0, 40) || "1";
  const base = options.name ?? fallbackBase;
  const file = join(directory, `${base}.${extension}`);
  writeFileSync(file, result.body);
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  const lines = [
    `已保存图片：${file}`,
    `像素尺寸：${String(width)}×${String(height)}（${String(Math.round(result.body.length / 1024))} KB）`,
    `原图网址：${result.finalUrl}`,
  ];
  if (Math.max(width, height) < 800) {
    lines.push("⚠ 图片长边不足 800px；若为 Shopify CDN 链接，去掉 _300x 或 ?width= 参数可获取高清原图。");
  }
  return lines.join("\n");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const outText = options.image ? await fetchImage(options) : await fetchPage(options);
  process.stdout.write(`${outText}\n`);
}

main().catch((error) => {
  const msg = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${msg}\n`);
  process.exitCode = 1;
});
