---
name: wiki-collect
description: 给 GolfSimWiki 六大高尔夫模拟器品类（launch-monitor / projector / enclosure / mat / software / accessory）收集真实硬件与软件参数的流程：主会话拆活，经 fleet 派多路收集苦工按「找品牌 → 列型号 → 收一款（含软件兼容表） → 复核」并行抓官方与专业渠道资料，每路只写 workspace-data/inbox/ 下自己的独立目录；主会话用 pnpm wiki 命令校验、入库、查过期价格、导出和拼图审主图。当用户说「收数据」「爬高尔夫硬件」「补型号」「更新价格或订阅年费」「跑一轮采集」「把某品牌收进来」时使用。
---

# wiki-collect（GolfSimWiki 六大品类采集）

一句话：**苦工只管照官方页面抄数字、原话和出处，主会话管检查、入库、审图和记账。**

几十路苦工同时跑也不会撞车：每路只写 `workspace-data/inbox/` 下分配给自己的独立子目录，SQLite 主库（`workspace-data/catalog.sqlite`）只由主会话通过 `pnpm wiki` 命令写入。

## 支持的六大品类（`CategoryId`）

| 品类标识 (`category`) | 品类定义文件                             | 收录重点与核心硬指标                                                                                                                    |
| --------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `launch-monitor`      | `content/categories/launch-monitor.json` | 追踪技术、摆放位置、最小房宽高深与球到幕布距离、左右手免搬动、偏置瞄准校准、`spin_rate/spin_axis/club_path/face_angle` 实测或推算方式   |
| `projector`           | `content/categories/projector.json`      | 最小/最大投射比（`throw_ratio_min/max`）、流明亮度、原生分辨率与画幅比、水平/垂直镜头位移、四角梯形校正                                 |
| `enclosure`           | `content/categories/enclosure.json`      | **外框实际占地宽高深（`outer_*_mm`）** 与 **幕布可视宽高（`viewable_*_mm`）** 严格区分、后墙缓冲退距（`rear_wall_buffer_mm`）、幕布层数 |
| `mat`                 | `content/categories/mat.json`            | 打击垫总厚度（`total_thickness_mm`，直接扣减房间有效层高）、肘腕缓冲评级（`joint_protection`）、可更换打击条                            |
| `software`            | `content/categories/software.json`       | 计费模式（`free/annual/one_time/hybrid`）、年费与买断价、最低显卡要求、游戏内偏置瞄准（`supports_offset_aim`）、球场数量                |
| `accessory`           | `content/categories/accessory.json`      | 车库空间改装件类别（侧装卷帘门电机 `jackshaft_opener`、防高抛挡板 `ceiling_baffle`、地面投影防撞罩等）、解决的障碍物与所需侧墙净空      |

## 分工

| 谁                    | 干什么                                                                                            | 不干什么                                   |
| --------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 主会话                | 定品类与范围、填任务书、派活、跑 `pnpm wiki check/ingest/backup/status/source-age`、审主图        | 自己手抄几十款参数；把苦工原始日志塞进对话 |
| 收集苦工（collector） | 取官方页与说明书、照抄参数与英文原话、下载白底官方图、写 `product.json`、交前跑 `pnpm wiki check` | 碰 `catalog.sqlite`、臆造参数、做 git 操作 |
| 复核苦工（reviewer）  | 对照 `evidence/` 里的原网页与 `.txt` 逐项核查数字、单位、实测/推算标注、美元区标价与缺失理由      | 修改任何文件                               |

派活的通用规矩（fleet 命令、返工续接、进度流水）照 `fleet-dispatch` skill 执行，本文只写 `GolfSimWiki` 六大品类收数据特有的规则。

## 开工前

1. `fleet pools` 确认 fleet 可用；不可用时按 `fleet-dispatch` 用本家子代理兜底。
2. 先读本机已有的一手核实底料：`workspace-data/research-seed/`（16 份已核实的品牌、软件、投影、防撞棚、打击垫与零售商渠道报告）。底料里已经验证过的官网直链和型号清单直接放进任务书，避免苦工盲搜被限流。
3. 读目标品类的 `content/categories/<category>.json` 与 `packages/catalog/src/types.ts`（核准 `STANDARD_PARAM_KEYS` 标准键名与枚举值），以及 `content/retailers.json`（核准允许入库的 `retailerId`）。
4. 跑 `pnpm wiki status` 与 `pnpm wiki source-age --days 30`，看清当前 6 大品类各收了多少款、缺哪些关键参数、有没有超过 30 天未复核的硬件标价或软件订阅年费。
5. 批量派活、自动验收入库、派复核、返工都可用 `tools/round.mjs`（账本记在 `.fleet/collect/<category>/`，不进 git）：

```bash
T=.claude/skills/wiki-collect/tools/round.mjs
node $T dispatch --category launch-monitor .fleet/briefs/<日期>-product-*.md
node $T watch    --category launch-monitor --seconds 500
node $T accept   --category launch-monitor <苦工编号或型号slug>...
node $T status   --category launch-monitor
node $T review   --category launch-monitor --size 4 --pool <强模型池>
node $T fix      --category launch-monitor <意见文件.json>
```

## 收件箱目录结构（`workspace-data/inbox/`）

```text
workspace-data/inbox/                               苦工交资料的收件箱，不进 git
├─ brands/<category>/brands.json                    第 1 步：品牌清单（可直接被 pnpm wiki ingest 入库）
├─ models/<category>/<brandSlug>/models.json        第 2 步：型号清单（供主会话排期与 brief.mjs 生成任务书）
├─ compatibility/<launchMonitorSlug>-compat.json    跨品类：发射监测仪 × 模拟软件兼容与厂商解锁年费规则
└─ products/<category>/<brandSlug>/<slug>/          第 3 步：一款产品一个独立文件夹
   ├─ product.json                                  单品完整资料（符合 CatalogProduct 入库结构）
   ├─ images/                                       下载的官方白底/纯色底产品原图（1.png / 1.jpg ...）
   └─ evidence/                                     tools/fetch.mjs 自动存档的原网页、PDF 与同名 .txt
```

每路苦工的任务书只授权写入它自己那一个子文件夹。`brandSlug` 与产品 `slug` 一律使用小写字母、数字与连字符（kebab-case），例如 `bushnell-launch-pro`、`carls-pro-enclosure-9x12`。

## GolfSimWiki 五条铁律（违反直接打回）

1. **强制锁定美国区美元 MSRP（`msrpUsd`）**：
   - 必须在 `en-US` / 美国区页面抓取美元官方零售价（USD）。部分跨国官网（如 Garmin、BenQ、Square Golf）会根据访问 IP 跳到欧元、英镑或日元店面；凡看到 `€`、`£`、`¥`、`CAD`、`AUD` 的价格一律禁止换算填入 `msrpUsd`，必须切回 `/en-us/` 美国官网或采用美国授权专业渠道（Carl's Place、Shop Indoor Golf、Rain or Shine Golf、PlayBetter）核实的美国 MSRP。
   - 定制询价且无公开统一标价的商用型号（如特定地区的商用报价），`msrpUsd` 与 `msrpSource` 填 `null`；若官方与主流渠道存在公开起始价分歧（如 Trackman 4 室内外起价），在 `summaryFact` 或相关参数中如实记录双来源出处。
2. **Shopify 站点 HTTP 429 限流走 `r.jina.ai` 转取**：
   - 高尔夫专业电商与品牌站（如 Shop Indoor Golf、Rain or Shine Golf、PlayBetter、Uneekor、Rapsodo、SkyTrak）大量基于 Shopify，高频抓取 `.json` 或产品页容易触发 `429 Too Many Requests`。
   - 遇到 `429` 或前端重度 JS 渲染拿不到正文时，使用 `node .claude/skills/wiki-collect/tools/fetch.mjs <网址> --out <目录> --jina`（内部通过 `https://r.jina.ai/<目标网址>` 提取干净文本并落盘到 `evidence/`），且同一站点连续请求间隔保持 20 秒以上；**最终写入 `product.json` 的 `source.url` 必须保留原始品牌官网或授权零售商 `https://` 网址**（严禁把 `r.jina.ai` 写进 `source.url`）。
3. **缺失值三分法（`ParameterValueRecord` 严禁留空猜测）**：
   - `STANDARD_PARAM_KEYS` 规定的品类核心参数必须逐项交代：找到确凿出处的写 `"status": "present"` 并附 `source`；未找到或不适用的必须写 `"status": "missing"` 并准确区分三种 `reason`：
     - `"not_disclosed"`：厂商官网、说明书与授权渠道均未公开该指标（如多数监测仪未公布明确的最小房间宽度）。
     - `"conflicting"`：官方两份文档或官网与说明书给出的数值互相打架（必须附 `note` 说明分歧，并在 `sources` 数组里列出两边各自的出处链接与原话）。
     - `"not_applicable"`：物理形态决定该指标不适用（如插电顶置监测仪的 `battery_hours`、纯吊挂防撞挡板的 `required_side_clearance_mm`）。
4. **物理与几何关键字段零含糊**：
   - **发射监测仪**：`spin_rate`、`spin_axis`、`club_path`、`face_angle` 四个布尔参数必须同时带上真实的 `"method": "measured" | "calculated" | "unsupported"`（如 R10 的总旋为雷达推算 `"calculated"`，GC3 为高速相机实测 `"measured"`）。
   - **防撞棚（`enclosure`）**：`outer_width_mm` / `outer_height_mm`（含金属框架与包边的实际外部占地）必须大于 `viewable_width_mm` / `viewable_height_mm`（白幕实际可视投射尺寸），且必须采集 `rear_wall_buffer_mm`（幕布距后墙缓冲净空，通常 12 英寸 = `305` mm）。
   - **软件兼容与隐藏年费（`softwareCompatibility`）**：每新增一款 `launch-monitor`，必须同步核实它连接 `gspro`、`awesome-golf`、`e6-connect`、`foresight-fsx-play` 所需的厂商会员档位（`requiredVendorTierName`）、厂商解锁年费（`requiredVendorAnnualUsd`，如 Bushnell Launch Pro 连第三方需 Foresight+ Gold `$599/yr`）以及一次性硬件解锁费（`oneTimeUnlockUsd`，如 Uneekor EYE MINI CORE 杆头数据解锁 `$1500`）。
5. **主图白底/纯色底合规审验**：
   - 下载的第一张产品图必须是整机正面或斜前方、白底或干净纯色底的官方标准商品图。**严禁**把车库实景挥杆照、客厅投影氛围照、手机 App 局部截图或尺寸线框图当成第一张主图。
   - 每批导出后主会话必须运行 `node .claude/skills/wiki-collect/tools/image-sheet.mjs` 生成主图总览表逐格肉眼核验，混入实景图或错型号图的立即退回重取。

## 四步收集流程

### 第 1 步 找品牌

- 起点优先采用 `workspace-data/research-seed/catalog.md` 与 `workspace-data/research-seed/competitors/retailer-tools.md` 中核实过的专业高尔夫模拟器渠道（Carl's Place、Shop Indoor Golf、Rain or Shine Golf、PlayBetter）分类页，辅以官网直链。
- 产出 `workspace-data/inbox/brands/<category>/brands.json`（顶层 `{ "brands": BrandRecord[] }`），经 `pnpm wiki check --file ...` 与 `pnpm wiki ingest --file ...` 写入主库。

### 第 2 步 列型号

- 按品牌派路，产出 `workspace-data/inbox/models/<category>/<brandSlug>/models.json`。
- 颜色变体、纯球包套装不算独立型号；物理尺寸不同（如防撞棚 `8x8`、`8x10.5`、`9x12`）或传感器/解锁层级不同（如 `EYE MINI CORE`、`EYE MINI LITE`、`EYE MINI`）算独立型号，换代机型记下上一代 `predecessorSlug`（如 `skytrak-st-max` 指向 `skytrak-plus`，`flightscope-mevo-gen2` 指向 `flightscope-mevo-plus`，`uneekor-eye-xo2` 指向 `uneekor-eye-xo`）。

### 第 3 步 收一款（含零售商链接与软件兼容规则）

- 一款产品一路苦工，写入 `workspace-data/inbox/products/<category>/<brandSlug>/<slug>/product.json`（如为发射监测仪，可在同一 JSON 中用 bundle 形式附带 `softwareCompatibility`，或单独提交到 `inbox/compatibility/`）。
- `retailerListings` 只允许使用 `content/retailers.json` 中登记的 `retailerId`（`carls-place`、`shop-indoor-golf`、`rain-or-shine`、`playbetter`、`amazon`、`official`），链接填干净的商品详情页 `https://` 原链，**严禁硬编码返佣参数**（返佣参数由站点导出构建层统一注入）。
- 苦工交活前必须自行运行 `pnpm wiki check --file <product.json>` 看到 `PASS` 方可回报。

### 第 4 步 复核与主图拼图审验

- 每 3～5 款派一路只读复核苦工，对照 `evidence/*.txt` 逐条核对：数值与单位换算、美国区美元 MSRP、`measured` vs `calculated` 标注、`outer_*_mm` vs `viewable_*_mm`、缺失理由三分法。
- 导出后运行 `node .claude/skills/wiki-collect/tools/image-sheet.mjs` 拼出全部产品主图网格，主会话肉眼筛除车库场景图、特写图和错图。

## CLI 常用命令速查（无 `--site` 参数，单站多品类架构）

```bash
# 1. 导入/重置种子库（content/seed/seed-bundle.json -> workspace-data/catalog.sqlite）
pnpm wiki seed

# 2. 干跑校验单个文件或整个收件箱目录（检查 JSON 结构、枚举、单位与 https:// 来源）
pnpm wiki check  --file workspace-data/inbox/products/launch-monitor/bushnell/bushnell-launch-pro/product.json
pnpm wiki check  --dir  workspace-data/inbox/products/launch-monitor

# 3. 校验通过后事务入库（自动写入或更新品牌、产品、图片二进制与软件兼容规则）
pnpm wiki ingest --dir  workspace-data/inbox/products/launch-monitor

# 4. 在线备份 SQLite 主库到 workspace-data/backups/（每批入库后必跑）
pnpm wiki backup

# 5. 查看 6 大品类与各品牌收录进度、缺图数、缺关键参数数、冲突参数数
pnpm wiki status
pnpm wiki status --format json

# 6. 检查超过 30 天未复核的硬件 MSRP 与软件订阅年费记录（发版前必查）
pnpm wiki source-age --days 30

# 7. 给已入库产品增量打补丁补参数（先 --dry-run 预览，覆盖已有值加 --replace）
pnpm wiki facts  --file workspace-data/inbox/patches-2026-12.json --dry-run
pnpm wiki facts  --file workspace-data/inbox/patches-2026-12.json

# 8. 下架超出范围的产品（删除前自动备份主库）
pnpm wiki remove --slug <product-slug>

# 9. 导出前端静态数据包（apps/site/src/data/catalog.json）与 Sharp WebP 商品图
pnpm wiki export
```

## 向用户汇报前检查清单

- [ ] 本批所有型号均有明确结论（已入库、退回返工中，或放弃并注明原因）。
- [ ] 入库后已执行 `pnpm wiki backup` 生成备份。
- [ ] 已执行 `pnpm wiki source-age --days 30` 确认无超期未核验的价格与软件订阅记录。
- [ ] 若包含新图片，已执行 `pnpm wiki export` 与 `node .claude/skills/wiki-collect/tools/image-sheet.mjs` 完成白底主图肉眼核验。
- [ ] 用通俗业务语言汇报各品类新增了哪些品牌与型号、总拥有成本/空间关键结论及需用户拍板的取舍项。

## 附带文件清单

| 文件                         | 给谁看       | 用途                                                                   |
| ---------------------------- | ------------ | ---------------------------------------------------------------------- |
| `references/资料格式.md`     | 苦工、主会话 | 六大品类 `product.json`、`brands.json`、软件兼容表与增量补丁完整规格   |
| `references/来源规则.md`     | 苦工、复核   | 官方/说明书/渠道/实测来源优先级、美元 MSRP 锁区、缺失值三分法          |
| `references/取网页.md`       | 苦工         | `tools/fetch.mjs` 用法、Shopify 429 走 `--jina` 转取、白底图下载技巧   |
| `templates/任务书-找品牌.md` | 主会话派活   | 第 1 步找品牌任务书模板                                                |
| `templates/任务书-列型号.md` | 主会话派活   | 第 2 步列型号任务书模板                                                |
| `templates/任务书-收一款.md` | 主会话派活   | 第 3 步收单品参数、图片、渠道链接与软件兼容规则任务书模板              |
| `templates/任务书-复核.md`   | 主会话派活   | 第 4 步只读原文对照复核任务书模板                                      |
| `tools/fetch.mjs`            | 苦工         | 单页抓取与图片下载工具（支持 Shopify JSON、PDF 抽字、`--jina` 防 429） |
| `tools/brief.mjs`            | 主会话       | 按品类读取 `content/categories/<category>.json` 批量生成任务书         |
| `tools/round.mjs`            | 主会话       | 按品类派活记账、自动 `check` + `ingest`、批量派复核与发回返工          |
| `tools/image-sheet.mjs`      | 主会话       | 将 `catalog.json` 产品主图拼成网格总览图，筛查车库实景照与错图         |
