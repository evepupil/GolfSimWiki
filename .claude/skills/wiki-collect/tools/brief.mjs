// 按 GolfSimWiki 六大品类批量生成采集与复核任务书，供主会话结合 round.mjs 并发派活。
//
// 用法：
//   node .claude/skills/wiki-collect/tools/brief.mjs models  --category <品类> --brands <brands.json> --pick 品牌slug,品牌slug
//   node .claude/skills/wiki-collect/tools/brief.mjs product --category <品类> --models <models.json> --pick 型号slug,型号slug [--focus 参数,参数]
//   node .claude/skills/wiki-collect/tools/brief.mjs review  --category <品类> --files <product.json>,<product.json> [--name 批次名]

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT_ROOT = resolve(SKILL_DIRECTORY, "..", "..", "..");

function parseArgs(argv) {
  const [kind, ...rest] = argv;
  const options = { kind };
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index];
    const value = rest[index + 1];
    if (!flag?.startsWith("--") || value === undefined) {
      throw new Error(`参数必须成对传入：--名字 值（出错位置：${String(flag)}）`);
    }
    options[flag.slice(2)] = value;
  }
  if (!["models", "product", "review"].includes(kind ?? "")) {
    throw new Error("第一个子命令只能是 models、product 或 review");
  }
  if (!options.category) {
    throw new Error("缺少 --category（可选：launch-monitor, projector, enclosure, mat, software, accessory）");
  }
  const catFile = join(PROJECT_ROOT, "content", "categories", `${options.category}.json`);
  if (!existsSync(catFile)) {
    throw new Error(`未找到品类定义文件：${catFile}`);
  }
  return options;
}

function template(name) {
  return readFileSync(join(SKILL_DIRECTORY, "templates", name), "utf8").replace(/^> 主会话填好[^\n]*\n\n/m, "");
}

function fill(text, values) {
  let result = text;
  for (const [key, value] of Object.entries(values)) {
    result = result.split(`{${key}}`).join(value);
  }
  const left = result.match(/\{[^}\s]{1,24}\}/g);
  if (left) {
    throw new Error(`模板中仍有未填充的占位符：${left.join("、")}`);
  }
  return result;
}

const list = (value) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
const readJson = (file) => JSON.parse(readFileSync(resolve(file), "utf8"));
const today = () => new Date().toISOString().slice(0, 10);
const slugify = (text) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function defaultFocus(category) {
  const categoryDef = readJson(join(PROJECT_ROOT, "content", "categories", `${category}.json`));
  return (categoryDef.parameters ?? []).map((param) => param.key).join("、");
}

function writeBriefFile(fileName, text, title, role) {
  const directory = join(PROJECT_ROOT, ".fleet", "briefs");
  mkdirSync(directory, { recursive: true });
  const path = join(directory, fileName);
  writeFileSync(path, text);
  return { path, title, role, timeout: fileName.includes("-product-") ? 60 : 40 };
}

export function modelsBriefs(options) {
  const brands = readJson(options.brands).brands ?? [];
  return list(options.pick).map((target) => {
    const brand = brands.find(
      (entry) => entry.slug === target.toLowerCase() || entry.name.toLowerCase() === target.toLowerCase(),
    );
    if (!brand) throw new Error(`brands.json 中未找到品牌：${target}`);
    const slug = brand.slug ?? slugify(brand.name);
    const text = fill(template("任务书-列型号.md"), {
      项目目录: PROJECT_ROOT,
      品类: options.category,
      品牌: brand.name,
      品牌标识: slug,
      官网: brand.websiteUrl ?? brand.website,
      目录页: brand.catalogUrl ?? brand.websiteUrl ?? "从官网主导航进入对应品类产品目录页",
      "已有型号，没有写「无」": options.existing ?? "无",
    });
    return writeBriefFile(
      `${today()}-models-${options.category}-${slug}.md`,
      text,
      `列型号：${options.category} - ${brand.name}`,
      "collector",
    );
  });
}

export function productBriefs(options) {
  const modelsDoc = readJson(options.models);
  const brandName = modelsDoc.brandName ?? modelsDoc.brand;
  const brandSlug = modelsDoc.brandSlug ?? slugify(brandName);
  const focus = options.focus ? list(options.focus).join("、") : defaultFocus(options.category);
  return list(options.pick).map((slug) => {
    const model = (modelsDoc.models ?? []).find((entry) => entry.slug === slug);
    if (!model) throw new Error(`models.json 中未找到型号：${slug}`);
    const modelName = model.modelName ?? model.model;
    const text = fill(template("任务书-收一款.md"), {
      项目目录: PROJECT_ROOT,
      品类: options.category,
      品牌: brandName,
      型号: modelName,
      品牌标识: brandSlug,
      型号标识: model.slug,
      官方产品页: model.officialUrl,
      "其他网址，没有写「无」": model.notes ? `无（备注：${model.notes}）` : "无",
      重点参数: focus,
      "无；或「已有，本次重点补齐：…」": "无",
    });
    return writeBriefFile(
      `${today()}-product-${model.slug}.md`,
      text,
      `收数据：${brandName} ${modelName}`,
      "collector",
    );
  });
}

export function reviewBrief(options) {
  const files = list(options.files).map((file) => resolve(PROJECT_ROOT, file));
  if (files.length === 0) throw new Error("缺少 --files");
  const name = options.name ?? `${options.category}-${today()}`;
  const withFiles = template("任务书-复核.md").replace(/^\{[^\n]*product\.json\}$/m, () =>
    files.map((file) => `- ${file}`).join("\n"),
  );
  const text = fill(withFiles, { 项目目录: PROJECT_ROOT, 批次名: name });
  const tag = slugify(name) || new Date().toISOString().slice(11, 19).replace(/:/g, "");
  return [writeBriefFile(`${today()}-review-${tag}.md`, text, `复核：${name}`, "reviewer")];
}

function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    const briefs =
      options.kind === "models"
        ? modelsBriefs(options)
        : options.kind === "product"
          ? productBriefs(options)
          : reviewBrief(options);
    const commands = briefs.map(
      (brief) =>
        `fleet run --role ${brief.role} --title "${brief.title}" --timeout ${String(brief.timeout)} --prompt-file "${brief.path}"`,
    );
    process.stdout.write(
      `已生成 ${String(briefs.length)} 份任务书。派发并记账：\n` +
        `node .claude/skills/wiki-collect/tools/round.mjs dispatch --category ${options.category} ${briefs.map((brief) => `"${brief.path}"`).join(" ")}\n` +
        `或手动逐条派发：\n${commands.join("\n")}\n`,
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${msg}\n`);
    process.exitCode = 1;
  }
}

if (
  process.argv[1] !== undefined &&
  resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()
) {
  main();
}
