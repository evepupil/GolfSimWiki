// GolfSimWiki 六大品类采集轮次调度与对账脚本：按品类（--category）派发任务书、自动跑 pnpm wiki check/ingest、批量派复核与返工。
//
// 用法（在项目根目录运行）：
//   node .claude/skills/wiki-collect/tools/round.mjs dispatch --category <品类> [--pool 池] [--timeout 分钟] <任务书>...
//   node .claude/skills/wiki-collect/tools/round.mjs watch    --category <品类> [--seconds 500]
//   node .claude/skills/wiki-collect/tools/round.mjs accept   --category <品类> <编号或型号slug>...
//   node .claude/skills/wiki-collect/tools/round.mjs status   --category <品类>
//   node .claude/skills/wiki-collect/tools/round.mjs review   --category <品类> [--size 4] [--pool 池]
//   node .claude/skills/wiki-collect/tools/round.mjs fix      --category <品类> <意见文件.json>

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { reviewBrief } from "./brief.mjs";
import {
  checkVerdicts,
  chunk,
  isRunning,
  laneForSlug,
  parseFleetList,
  passedCheck,
  pendingReviews,
  readBrief,
  reportExcerpt,
} from "./round-lib.mjs";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

const USAGE = [
  "用法：node .claude/skills/wiki-collect/tools/round.mjs <命令> --category <品类> ...",
  "  dispatch [--pool 池] [--timeout 分钟] <任务书>...   派出去并记账",
  "  watch [--seconds 500]                               限定时间等待苦工结束，自动校验并入库",
  "  accept <编号或型号slug>...                          手动触发校验、入库并排进复核队列",
  "  status                                              查看本轮各型号进度",
  "  review [--size 4] [--pool 池] [--timeout 分钟]      将待复核单品按批派发复核",
  "  fix <意见文件.json>                                 将复核意见发回原采集苦工返工",
].join("\n");

const say = (text) => process.stdout.write(`${text}\n`);
const indent = (text) =>
  text
    .trim()
    .split(/\r?\n/)
    .map((line) => `   ${line}`)
    .join("\n");
const toPosix = (filePath) => filePath.replace(/\\/g, "/");
const now = () => new Date().toISOString();

function ledger(category) {
  const directory = join(PROJECT_ROOT, ".fleet", "collect", category);
  return {
    directory,
    lanes: join(directory, "lanes.jsonl"),
    queue: join(directory, "review-queue.jsonl"),
    processed: join(directory, "processed.txt"),
  };
}

const readLines = (file) => (existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean) : []);
const readJsonl = (file) => readLines(file).map((line) => JSON.parse(line));

function appendLine(file, line) {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${line}\n`);
}

function quote(arg) {
  if (arg.includes('"')) throw new Error(`参数中不能包含双引号：${arg}`);
  return /^[\w./:\\,=-]+$/.test(arg) ? arg : `"${arg}"`;
}

function run(command, args, timeoutSeconds) {
  const result = spawnSync([command, ...args.map(quote)].join(" "), {
    cwd: PROJECT_ROOT,
    shell: true,
    encoding: "utf8",
    timeout: timeoutSeconds * 1000,
    windowsHide: true,
  });
  return { ok: result.status === 0, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

const fleetStatuses = () => new Map(parseFleetList(run("fleet", ["ps"], 60).output).map((row) => [row.id, row.status]));

function findProductFile(category, slug) {
  const productsDir = join(PROJECT_ROOT, "workspace-data", "inbox", "products", category);
  if (!existsSync(productsDir)) return undefined;
  for (const brand of readdirSync(productsDir)) {
    const file = join(productsDir, brand, slug, "product.json");
    if (existsSync(file)) return toPosix(relative(PROJECT_ROOT, file));
  }
  return undefined;
}

function dispatchBrief(options, briefPath) {
  const brief = readBrief(readFileSync(briefPath, "utf8"), options.category);
  const title = brief.title.replaceAll('"', "”");
  const args = ["run", "--role", brief.role, "--title", title, "--timeout", String(options.timeout ?? brief.timeout)];
  if (options.pool !== undefined) args.push("--pool", options.pool);
  args.push("--prompt-file", briefPath);
  const { output } = run("fleet", args, 90);
  const id = /^(w[a-z0-9]{5})\b/m.exec(output)?.[1];
  if (id === undefined) {
    say(`派发失败：${title}\n${indent(output)}`);
    return;
  }
  appendLine(
    ledger(options.category).lanes,
    JSON.stringify({ id, ...brief, title, brief: toPosix(relative(PROJECT_ROOT, briefPath)), at: now() }),
  );
  say(`${id}  ${title}`);
}

function dispatch(options) {
  if (options.positional.length === 0) throw new Error("缺少任务书文件路径");
  for (const file of options.positional) dispatchBrief(options, resolve(file));
}

function accept(options, targets) {
  const { category } = options;
  const files = ledger(category);
  const lanes = readJsonl(files.lanes);
  for (const target of targets) {
    const byId = /^w[a-z0-9]{5}$/.test(target);
    const matchedById = lanes.filter((entry) => entry.id === target);
    const lane = byId ? matchedById[matchedById.length - 1] : laneForSlug(lanes, target);
    if (byId && lane === undefined) {
      say(`== ${target}：当前品类账本中无此苦工记录`);
      continue;
    }
    if (lane !== undefined && lane.kind !== "product") {
      say(`== ${lane.id} ${lane.title}：非单品采集任务，请用 fleet show ${lane.id} 查看回报`);
      continue;
    }
    const slug = lane?.slug ?? target;
    const file = lane?.file ?? findProductFile(category, slug);
    say(`== ${lane?.id ?? "—"} ${slug}`);
    if (byId) {
      const show = run("fleet", ["show", target], 60).output;
      const summary = reportExcerpt(show, "SUMMARY");
      const blocked = reportExcerpt(show, "BLOCKED");
      if (summary !== "") say(`   回报：${summary}`);
      if (blocked !== "" && !/^(无|没有|none)/i.test(blocked)) say(`   阻塞：${blocked}`);
    }
    if (file === undefined || !existsSync(join(PROJECT_ROOT, file))) {
      say("   未找到 product.json");
      continue;
    }
    const check = run("pnpm", ["-s", "wiki", "check", "--file", file], 180).output;
    const lines = check.split(/\r?\n/).filter((line) => line.trim() !== "");
    say(indent(lines.slice(0, 8).join("\n")));
    if (!passedCheck(check)) continue;
    const ingest = run("pnpm", ["-s", "wiki", "ingest", "--file", file], 300);
    if (ingest.ok && /^SAVED\s+/m.test(ingest.output)) {
      appendLine(files.queue, JSON.stringify({ slug, file, at: now() }));
      say("   已通过校验并写入 catalog.sqlite，排入待复核队列");
    } else {
      say(`   入库失败：\n${indent(ingest.output)}`);
    }
  }
}

function watch(options) {
  const files = ledger(options.category);
  const deadline = Date.now() + Number(options.seconds ?? 500) * 1000;
  const processed = new Set(readLines(files.processed));
  for (;;) {
    const lanes = new Map(readJsonl(files.lanes).map((lane) => [lane.id, lane]));
    const rows = parseFleetList(run("fleet", ["ps"], 60).output).filter((row) => lanes.has(row.id));
    for (const row of rows) {
      const key = `${row.id} ${row.duration}`;
      if (isRunning(row.status) || processed.has(key)) continue;
      processed.add(key);
      appendLine(files.processed, key);
      say(`-- ${row.id} ${row.status} ${row.duration} ${row.title}`);
      if (lanes.get(row.id)?.kind === "product") accept(options, [row.id]);
    }
    const running = rows.filter((row) => isRunning(row.status)).map((row) => row.id);
    if (running.length === 0) {
      say("当前品类账本上已无运行中的苦工");
      return;
    }
    const left = Math.floor((deadline - Date.now()) / 1000);
    if (left < 20) {
      say(`仍有 ${String(running.length)} 路在运行：${running.join(" ")}`);
      return;
    }
    const wait = Math.min(60, left);
    run("fleet", ["wait", ...running, "--any", "--timeout", String(wait)], wait + 30);
  }
}

function status(options) {
  const { category } = options;
  const files = ledger(category);
  const lanes = readJsonl(files.lanes);
  if (lanes.length === 0) {
    say("当前品类账本尚无派发记录");
    return;
  }
  const statuses = fleetStatuses();
  const reviewed = new Set(lanes.filter((lane) => lane.kind === "review").flatMap((lane) => lane.slugs ?? []));
  const queuedSlugs = new Set(readJsonl(files.queue).map((entry) => entry.slug));
  const products = [
    ...new Map(lanes.filter((lane) => lane.kind === "product").map((lane) => [lane.slug, lane])).values(),
  ];
  const running = (lane) => isRunning(statuses.get(lane.id) ?? "");
  const hasFile = (lane) => existsSync(join(PROJECT_ROOT, lane.file));

  const verdicts = new Map();
  const toCheck = products.filter((lane) => !queuedSlugs.has(lane.slug) && !running(lane) && hasFile(lane));
  for (const batch of chunk(toCheck, 30)) {
    const args = ["-s", "wiki", "check", ...batch.flatMap((lane) => ["--file", lane.file])];
    for (const [file, verdict] of checkVerdicts(run("pnpm", args, 600).output)) {
      verdicts.set(file, verdict);
    }
  }

  const counts = new Map();
  for (const lane of products) {
    const state = running(lane)
      ? "在跑"
      : queuedSlugs.has(lane.slug)
        ? reviewed.has(lane.slug)
          ? "已入库、已复核"
          : "已入库、待复核"
        : !hasFile(lane)
          ? "没有文件"
          : verdicts.get(lane.file) === "PASS"
            ? "校验PASS、待入库"
            : "校验FAIL";
    counts.set(state, (counts.get(state) ?? 0) + 1);
    say(`${lane.slug.padEnd(44)} ${state.padEnd(12)} ${lane.id}`);
  }
  say(
    `\n单品采集共 ${String(products.length)} 款：${[...counts].map(([state, count]) => `${state} ${String(count)}`).join("，")}`,
  );
  say(`待派复核：${String(pendingReviews(readJsonl(files.queue), lanes).length)} 款`);
}

function review(options) {
  const { category } = options;
  const lanes = readJsonl(ledger(category).lanes);
  const pending = pendingReviews(readJsonl(ledger(category).queue), lanes);
  if (pending.length === 0) {
    say("当前没有待复核的单品");
    return;
  }
  let number = lanes.filter((lane) => lane.kind === "review").length + 1;
  for (const batch of chunk(pending, Number(options.size ?? 4))) {
    const [brief] = reviewBrief({
      category,
      files: batch.map((entry) => entry.file).join(","),
      name: `${category} 第 ${String(number)} 批`,
    });
    dispatchBrief(options, brief.path);
    number += 1;
  }
}

function fix(options) {
  const [file] = options.positional;
  if (file === undefined) throw new Error("缺少返工意见 JSON 文件");
  const fixes = JSON.parse(readFileSync(resolve(file), "utf8"));
  if (!Array.isArray(fixes)) {
    throw new Error('意见文件必须为数组：[{ "slug": "型号标识", "message": "修改要求" }]');
  }
  const files = ledger(options.category);
  const lanes = readJsonl(files.lanes);
  const statuses = fleetStatuses();
  const directory = join(files.directory, "fixes");
  mkdirSync(directory, { recursive: true });
  for (const [index, item] of fixes.entries()) {
    const lane = laneForSlug(lanes, item.slug);
    if (lane === undefined) {
      say(`未找到负责 ${String(item.slug)} 的采集苦工`);
      continue;
    }
    if (isRunning(statuses.get(lane.id) ?? "")) {
      say(`${lane.id} ${String(item.slug)}：仍在运行中，待停下后再发`);
      continue;
    }
    const messageFile = join(directory, `${lane.id}-${String(Date.now())}-${String(index)}.md`);
    writeFileSync(messageFile, `${String(item.message)}\n\n修正后重新执行 pnpm wiki check 确认输出 PASS 再回报。\n`);
    const { ok, output } = run("fleet", ["send", lane.id, "--timeout", "15", "--prompt-file", messageFile], 60);
    say(
      ok
        ? `${lane.id} ${String(item.slug)}：已发回返工`
        : `发送失败 ${lane.id} ${String(item.slug)}：${output.trim().split(/\r?\n/)[0] ?? ""}`,
    );
  }
}

const COMMANDS = {
  dispatch,
  watch,
  accept: (options) => {
    accept(options, options.positional);
  },
  status,
  review,
  fix,
};

function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (command === undefined || !Object.hasOwn(COMMANDS, command)) throw new Error(USAGE);
  const options = { command, positional: [] };
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (!arg.startsWith("--")) {
      options.positional.push(arg);
      continue;
    }
    const value = rest[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} 后面必须紧跟参数值`);
    options[arg.slice(2)] = value;
    index += 1;
  }
  if (options.category === undefined) throw new Error("缺少 --category 参数");
  const catPath = join(PROJECT_ROOT, "content", "categories", `${options.category}.json`);
  if (!existsSync(catPath)) {
    throw new Error(
      `未知品类 ${String(options.category)}（未找到 content/categories/${String(options.category)}.json）`,
    );
  }
  return options;
}

try {
  const options = parseArgs(process.argv.slice(2));
  COMMANDS[options.command](options);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
