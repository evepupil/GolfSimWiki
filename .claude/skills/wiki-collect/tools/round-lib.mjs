// GolfSimWiki 多品类采集轮次对账纯逻辑：解析任务书、读取 fleet 苦工状态、解析 pnpm wiki check 的 PASS/FAIL 输出。

const KINDS = {
  收一款: { kind: "product", prefix: "收数据", role: "collector", timeout: 60 },
  列型号: { kind: "models", prefix: "列型号", role: "collector", timeout: 40 },
  找品牌: { kind: "brands", prefix: "找品牌", role: "collector", timeout: 40 },
  复核: { kind: "review", prefix: "复核", role: "reviewer", timeout: 40 },
};

const PRODUCT_FOLDER = /inbox[\\/]products[\\/]([a-z0-9-]+)[\\/]([a-z0-9-]+)[\\/]([a-z0-9-]+)[\\/]/;
const REVIEWED_FILE = /^- .*products[\\/][a-z0-9-]+[\\/][a-z0-9-]+[\\/]([a-z0-9-]+)[\\/]product\.json\s*$/gm;

export function readBrief(text, category) {
  const heading = /^# 任务书：(.+?)（(.+)）\s*$/m.exec(text);
  if (heading === null) {
    throw new Error("任务书首行必须为「# 任务书：种类（名字）」");
  }
  const [, label, name] = heading;
  const kind = KINDS[label];
  if (kind === undefined) {
    throw new Error(`不认识的任务书种类：${label}`);
  }
  const brief = {
    kind: kind.kind,
    title: `${kind.prefix}：${name}`,
    role: kind.role,
    timeout: kind.timeout,
  };
  if (kind.kind === "product") {
    const folder = PRODUCT_FOLDER.exec(text);
    if (folder === null) {
      throw new Error("收一款任务书中未找到 workspace-data/inbox/products/<category>/<brand>/<slug>/ 路径");
    }
    const [, matchedCat, brand, slug] = folder;
    const cat = matchedCat || category;
    return {
      ...brief,
      slug,
      file: `workspace-data/inbox/products/${cat}/${brand}/${slug}/product.json`,
    };
  }
  if (kind.kind === "review") {
    return {
      ...brief,
      slugs: [...text.matchAll(REVIEWED_FILE)].map((match) => match[1]),
    };
  }
  return brief;
}

export function parseFleetList(output) {
  return output.split(/\r?\n/).flatMap((line) => {
    const cells = line.trim().split(/\s{2,}/);
    if (!/^w[a-z0-9]{5}$/.test(cells[0] ?? "")) return [];
    const [id, status = "", role = "", pool = "", duration = "", title = ""] = cells;
    return [{ id, status, role, pool, duration, title }];
  });
}

export const isRunning = (status) => /^(工作中|排队中|启动中|running|queued|starting)/i.test(status);

export function laneForSlug(lanes, slug) {
  const matched = lanes.filter((lane) => lane.kind === "product" && lane.slug === slug);
  return matched[matched.length - 1];
}

export function pendingReviews(queue, lanes) {
  const reviewed = new Set(lanes.filter((lane) => lane.kind === "review").flatMap((lane) => lane.slugs ?? []));
  const latest = new Map();
  for (const entry of queue) latest.set(entry.slug, entry);
  return [...latest.values()].filter((entry) => !reviewed.has(entry.slug));
}

export function chunk(items, size) {
  if (!Number.isInteger(size) || size < 1) throw new Error("批次大小必须为正整数");
  const batches = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

const REPORT_SECTIONS = ["SUMMARY", "FILES", "VERIFY", "SELF_REPORT", "BLOCKED"];

export function reportExcerpt(show, section, limit = 300) {
  const body = show.slice(Math.max(0, show.lastIndexOf("最新回报")));
  const start = body.search(new RegExp(`【${section}】|^${section}\\s*[:：]`, "m"));
  if (start === -1) return "";
  const rest = body.slice(start).replace(new RegExp(`^(【${section}】|${section}\\s*[:：])`), "");
  const others = REPORT_SECTIONS.filter((name) => name !== section)
    .map((name) => rest.search(new RegExp(`【${name}】|^${name}\\s*[:：]`, "m")))
    .filter((index) => index !== -1);
  const text = rest
    .slice(0, others.length > 0 ? Math.min(...others) : undefined)
    .replace(/\s+/g, " ")
    .trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

export const passedCheck = (output) => /^PASS\s+/m.test(output) && !/^FAIL\s+/m.test(output);

export function checkVerdicts(output) {
  const verdicts = new Map();
  for (const match of output.matchAll(/^(PASS|FAIL)\s+(\S+?product\.json)/gm)) {
    verdicts.set(match[2].replace(/\\/g, "/"), match[1]);
  }
  return verdicts;
}
