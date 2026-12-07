import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * 解析标准 .env 文本内容：支持注释行、空行、可选 `export ` 前缀、单双引号包裹以及值内含 `=`。
 */
export function parseDotEnvText(raw: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  const lines = raw.replace(/^\uFEFF/, "").split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }

    const withoutExport = trimmed.startsWith("export ") ? trimmed.slice("export ".length).trimStart() : trimmed;
    const eqIndex = withoutExport.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const key = withoutExport.slice(0, eqIndex).trim();
    if (!ENV_KEY_PATTERN.test(key)) {
      continue;
    }

    let value = withoutExport.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else {
      const inlineCommentIdx = value.indexOf(" #");
      if (inlineCommentIdx !== -1) {
        value = value.slice(0, inlineCommentIdx).trim();
      }
    }

    parsed[key] = value;
  }

  return parsed;
}

/**
 * 按优先级合并仓库根目录 `.env`、`.env.local` 与当前终端环境变量：
 * 终端已显式传入的变量优先级最高，其次 `.env.local`，最后 `.env`。
 */
export function loadProjectEnv(
  projectRoot: string,
  baseEnv: NodeJS.ProcessEnv = process.env,
): Readonly<Record<string, string | undefined>> {
  const fileValues: Record<string, string> = {};

  for (const fileName of [".env", ".env.local"]) {
    const filePath = join(projectRoot, fileName);
    if (!existsSync(filePath)) {
      continue;
    }
    try {
      const raw = readFileSync(filePath, "utf8");
      Object.assign(fileValues, parseDotEnvText(raw));
    } catch {
      // 忽略不可读环境文件，保持 CLI 命令可正常执行
    }
  }

  const merged: Record<string, string | undefined> = { ...fileValues };
  for (const [key, val] of Object.entries(baseEnv)) {
    if (val !== undefined) {
      merged[key] = val;
    }
  }
  return merged;
}
