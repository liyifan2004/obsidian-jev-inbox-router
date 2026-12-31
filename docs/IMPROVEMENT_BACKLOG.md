# 优化清单（Improvement Backlog）

系统审查产出。每项含：证据（文件:行）、影响、方案、验收标准。状态：`待处理` / `已处理` / `不处理`。
优先级：P0 数据丢失/崩溃 · P1 核心缺陷/高频障碍 · P2 明确收益的改进 · P3 低风险优化。

审查日期：2026-10-23。证据等级：**确认缺陷**（有代码证据）/ **设计改进**（非 bug）/ **待核实**。

---

## ISS-001（P1，确认缺陷）撤销回写可能覆盖用户后续编辑
- **证据**：`src/router.ts:270-288`——`undo()` 直接 `vault.modify(file, entry.previousContent)`，不校验笔记自分流后是否被编辑过。
- **影响**：分流后用户又改了笔记，此时撤销会把整篇打回分流时刻的内容，**丢用户改动**。属数据丢失风险。
- **方案**：UndoEntry 增加可选 `writtenHash`（分流写完后的正文指纹，route() 末尾 `cachedRead` 计算）；undo() 先读当前内容比对，不一致则只挪回原位、不回写内容，并如实提示。旧数据无该字段时维持原行为（存量条目最多 10 条、生命周期短）。
- **验收**：新增 router 单测——分流后改内容再撤销，内容不被覆盖、文件仍回原位；原撤销用例不回归。
- **状态**：已处理（2026-10-23）

## ISS-002（P1，确认缺陷）手动移动复用旧判断结果，详情/撤销信息错位
- **证据**：`src/main.ts:668-695`——`moveFileTo` 无条件取 `this.lastResult?.result.decision` 作为本次 decision；`lastResult` 可能来自**另一文件**或更早的判断，其 `categoryKey/targetFolder` 与本次移动无关。
- **影响**：右键「移动到…」移动文件 B 后，「显示上次判断」弹窗展示文件 A 的分类与目标（与实际去向不符）；`jev` 决策语义错乱。
- **方案**：`moveFileTo` 仅当 `lastResult.file` 与当前文件同路径且 `decision.targetFolder` 与目标一致时才复用；否则构造 manual decision（已有兜底逻辑，main.ts:674-686）。
- **验收**：类型检查过；逻辑上 manual decision 的 `targetFolder` 必等于实际移动目标。
- **状态**：已处理（2026-10-23）

## ISS-003（P2，确认缺陷）设置布尔字段不校验类型
- **证据**：`src/settings-normalize.ts:77-82` 用 `{...DEFAULT_SETTINGS, ...source}` 展开；数值/枚举逐一校验，**布尔字段没有任何校验**。`types.ts` 里布尔字段有 9 个（autoRouteEnabled、moveOnJudge、lowValueEnabled、blockEnabled 等）。
- **影响**：手改 data.json（README 明示"用户可以手改"）或旧版本残留脏数据时，`"false"`/`0`/`1` 等会被当真值，**自动分流可能意外开启**。与 normalize 头注释"输入按不可信处理"的自我要求不符。
- **方案**：加 `bool(value, fallback)`，对全部布尔字段统一校验（系统化，不是只修 moveOnJudge）。
- **验收**：新增 settings-normalize 单测覆盖字符串/数字/缺失三类输入。
- **状态**：已处理（2026-10-23）

## ISS-004（P2，确认缺陷）onunload 丢弃未落盘的缓存/撤销更新
- **证据**：`src/main.ts:68-86`——`onunload` 清掉 `this.saveTimer` 但不触发 `persist()`；`scheduleSave` 防抖 800ms。
- **影响**：最后一次分流后 800ms 内退出 Obsidian → 该次缓存与撤销记录丢失，重启后无法撤销。频率低但后果是"撤销失灵"。
- **方案**：`onunload` 里清 timer 后同步触发一次 `void this.persist()`（saveData 由 Obsidian 排队）。
- **验收**：代码走查；不引入重复保存（persist 幂等）。
- **状态**：已处理（2026-10-23）

## ISS-005（P2，确认缺陷）README 与实际行为漂移
- **证据**：`README.md:96` 写"161 个用例"，实际 193（2026-10-23 verify）；`README.md:32` 写 F 类"只标记，不移动"，实际 `deletionHandling` 可配（默认 mark）。
- **影响**：文档失真，维护者误判测试规模与安全边界。
- **方案**：数字改为动态表述（"190+ 用例"或直接 193 并注明随代码更新）；F 类表述补"默认只标记，可配置为移动/忽略"。README.en.md 同步。
- **验收**：与 `npm run verify` 实际输出一致。
- **状态**：已处理（2026-10-23）

## ISS-006（P2，设计改进）建议模式的判断块不写明"未移动"的原因
- **证据**：`src/router.ts:186-198`——建议模式下 `allowMove=false` 但 `blockedReason` 为空，判断块只显示"（未移动）"。
- **影响**：日后翻到旧笔记，无法从判断块区分"建议模式未移动"与"门槛未过被拦截"。
- **方案**：`options.allowMove === false` 且无其他 blockedReason 时，置 `blockedReason = t("blockedSuggestionMode")`（i18n 新键，zh/en 两份）。
- **验收**：note-writer/router 现有用例不回归；新增断言（可放 router.test.ts）。
- **状态**：已处理（2026-10-23）

## ISS-007（P3，设计改进）dryRun 不写缓存，自动确认模式重复计费
- **证据**：`src/router.ts:160` dryRun 提前 return，跳过 `setCache`；`autoRouteRequireConfirm` 路径走 dryRun（main.ts:510-513）。
- **影响**：开启"自动分流前确认"时，同一内容每次 modify 都会重新调用 JEV。
- **方案**：dryRun 也写缓存（只缓存判断，不写文件）。需确认与"只判断"命令语义兼容（命令带 force，不受影响）。
- **验收**：router 单测：dryRun 两次，第二次 fromCache=true。
- **状态**：已处理（2026-11-02）。dryRun 现在在 return 前写缓存；"只判断"命令带 `force`，不受缓存影响（force 会跳过缓存读取，行为不变）。新增用例「dryRun 连续两次，第二次命中缓存不再调用 JEV」。

## ISS-008（P3，设计改进）批量扫描后只有最后一篇的建议可一键接受
- **证据**：`main.ts:722-801` 循环内每篇 `runRoute` 都覆盖 `lastSuggestion`。
- **影响**：建议模式批量扫描后，状态栏「接受」只作用于最后一篇，容易误解。
- **方案**：候选方向——扫描结束后不显示「接受」项（改为提示逐篇打开处理），或维护小型建议队列。属交互设计决策，动手前需定方案。
- **状态**：待处理

## ISS-009（P3，确认缺陷）撤销失败即丢失该条记录
- **证据**：`main.ts:805-810` 先 `pop()` 再 `router.undo()`，失败不回推。
- **影响**：文件被移走/删除导致撤销失败时，该记录不可重试。
- **方案**：失败时回推栈顶或保留为"待处理撤销"。
- **状态**：已处理（2026-11-02）。`router.undo` 返回值加 `reason` 字段区分三类失败：
  - `missing`（文件已不存在）→ 记录无法再用，丢弃并明说；
  - `conflict`（原位置被同名文件占用）→ **什么都不做**（冲突在任何写操作之前预检），记录保留可重试；
  - `error`（移动/回写抛错）→ 记录保留可重试。
  保留记录时重新挂出撤销入口，用户处理完可直接再点，不必翻命令面板。新增用例「原位置被同名文件占住时返回 conflict，且什么都没动」。

## ISS-010（P3，理论风险）新增分类 key 兜底可碰撞
- **证据**：`settings-tab.ts:397` `K${Date.now() % 1000}`；`presets.ts:625-650` 的 remap 有 while 防撞，这里没有。
- **影响**：A~Z 全占用后再新增分类，1 秒内连点两次可能同 key。
- **方案**：复用 `remapPresetKeys` 同款 while 防撞。
- **状态**：待处理

## ISS-011（P2，已核实无问题）minAppVersion 与所用 API 的版本要求
- **证据**：下载官方 `obsidian-api/obsidian.d.ts`（2026-10-23 master）查 `@since` 标注：`Vault.process`=1.1.0、`FileManager.processFrontMatter`=1.4.4、`Vault.createFolder`=1.4.0、`FileManager.renameFile`=0.11.0、`addStatusBarItem`/`addRibbonIcon`/`cachedRead`=0.9.7、`SuggestModal`=0.9.20、`Menu.showAtPosition`=1.1.0。本插件声明 `minAppVersion: 1.5.0`。
- **结论**：所用 API 全部 ≤1.4.4，minAppVersion 1.5.0 覆盖充分，**无需改 manifest，也无需换写法**。
- **状态**：已处理（核实结论，无代码改动）

## ISS-012（P3，设计改进）「恢复全部默认设置」不清 undo 栈，语义不对称
- **证据**：`settings-tab.ts:934-946` 只重置 settings；确认文案说"全部设置…回到初始状态"。
- **影响**：轻微；用户可能误以为历史记录也清了。
- **方案**：文案补一句"撤销历史保留"，或提供清空选项。
- **状态**：已处理（0.3.0）。文案明确「撤销历史保留」；同时修复确认文案承诺清空判断缓存但代码未清的问题（现在会调用 `clearCache()`）。

## ISS-013（P3，设计改进）删除类识别依赖 key=F 或 label 含"删除/delete"
- **证据**：`rules.ts:46-53`。
- **影响**：用户自建删除类（如 key="X"、label="垃圾"）时 F 类处置不生效，被判删除的笔记会照常移动。
- **方案**：设置页为「删除类」提供显式选择（一个下拉），`resolveDeletionKey` 优先读显式配置。属配置语义增强，需迁移方案。
- **状态**：已处理（0.3.0）。新增显式设置 `deletionCategoryKey`（设置 → 自动分流 → 删除类分类），`resolveDeletionKey` 只认显式配置；旧数据按旧启发式迁移一次。未配置或所选分类停用时，设置页显示警告且路由时弹出 Notice 显式提醒，不静默放行也不静默拦截。

## ISS-014（P3，设计改进）缺单篇豁免机制
- **证据**：对标 Auto Note Mover 的 frontmatter 单篇禁用（`AutoNoteMover: disable`），本插件无对应能力（调研见 docs/TECHNICAL_REFERENCES.md TR-03）。
- **影响**：某篇笔记不想被判断/移动（如草稿、模板）时，只能整体关自动分流或移出收件箱。
- **方案**：frontmatter 含 `jev: disable`（或 `jev-disable: true`）的笔记跳过一切分流；`toJudgeInput` 时把该字段视为插件字段一并剥掉与否需定夺。
- **状态**：待处理

## ISS-015（P3，设计改进）同名冲突静默改名
- **证据**：`router.ts` moveFile 用 `名字 1.md` 后缀自动改名，不提示用户；Auto Note Mover 同场景选择警告并中止。
- **影响**：用户可能不知道笔记被改了名，日后搜索原名找不到。
- **方案**：移动结果 basename 变化时 Notice 提示"已改名为 X 以免冲突"。
- **状态**：已处理（0.3.0）。同名冲突时弹出选择框：覆盖（原文件移到回收站）/ 保留两者并改名 / 取消；改名或覆盖都会显示 Notice，改名还写进判断块。

## ISS-016（P3，设计改进）`undo()` 内容回写已改 `vault.process`（原子写）
- **证据**：官方自检清单推荐后台编辑用 `Vault.process`（TR-02）。
- **状态**：已处理（2026-10-23，随 TR-02 采纳落地）

## ISS-017（P2，确认缺陷）manifest 描述与实际行为自相矛盾
- **证据**：manifest.json 原文案 "It never writes content; it only decides where things should go."，但插件会写判断块（jev-route:start/end）与 frontmatter（jev-category 等）；README.en.md:17 "It never writes anything for you." 同病（紧跟的限定 "No summaries, no expansion, no rewriting" 才是本意）。属上架评审高风险误导项（调研结论见 TR-05）。
- **影响**：用户/评审按字面理解会认为插件零写入，与实际不符。
- **方案**：manifest 描述改为如实表述（"…and record the decision in the note. It never generates or rewrites your content."）；README 两处首句补限定。
- **状态**：已处理（2026-10-23，manifest.json 已改；README 措辞随下一批次一并润色）

## ISS-018（P2，兼容性）移动端状态栏不可见，无降级路径提示
- **证据**：官方 obsidian.d.ts `addStatusBarItem` 注明 "Not available on mobile."（TR-05 已一手核实）；`isDesktopOnly: false` 且 `src/` 无任何 `Platform.isMobile*` 分支。建议模式的「接受」入口在手机上完全不可见。
- **影响**：移动端用户只能走命令面板/右键菜单，但插件未在文档或界面内说明，易被当成功能缺失。
- **方案**：①`Platform.isMobileApp` 时以 Notice/命令提示替代状态栏入口；②README 移动端体验说明；③`emulateMobile` 自测清单。
- **状态**：部分处理。①已实施且 0.3.0 修复：移动端不创建状态栏项，接受/撤销降级为**带按钮的常驻 Notice**，且不再受「状态栏」开关影响。②③未做：README 移动端说明与真机自测清单待补。

## ISS-019（P3，文档）网络使用披露缺"独立声明段"格式
- **证据**：README 的端点/计费/发送范围散在 About 与 Known limitations 两节；《Developer policies》要求 README 有明确的网络使用声明（列出远程服务、原因、发送内容）。
- **影响**：审核可能要求补充；现状信息其实齐全，只是格式不合惯例。
- **方案**：README/README.en 增加「网络使用 / Network usage」小节，把端点、发送内容、不发送内容、关闭方式汇总到一处。
- **状态**：已处理（0.3.0）。README.md / README.en.md 增加独立的「网络使用 / Network usage」表格：远程服务、目的、发出什么、不发出什么、怎么关闭。

## ISS-020（P3，工程对齐）构建/工程结构与 sample-plugin 现状有差距
- **证据**：TR-05 A4 对照（2026-10 sample-plugin）：esbuild target es2018 vs 推荐 es2018→es2021、`builtin-modules` 包 vs `node:module` builtinModules、无 eslint-plugin-obsidianmd、无 version-bump 脚本、tsconfig 非全 strict。
- **影响**：无功能影响；影响维护效率与上架评审印象。
- **方案**：渐进对齐（分多个小 PR），strict 化另开任务。
- **状态**：待处理

---

## ISS-026（P1，确认缺陷）eslint 配置写了但从未执行
- **证据**：`eslint.config.mjs` 存在于仓库，`eslint-plugin-obsidianmd` 已装在 devDependencies，但 `package.json` 的 `verify` 脚本里没有 lint 步骤，`.github/workflows/ci.yml` 里也没有 lint 步骤 —— **配置写了、规则装了，就是没人跑**。
- **影响**：商店审查用的规则集就在本地，却要等发版后被商店打回才发现问题。同 fleet 的 obsidian-media-speed-enhancer 1.0.42 因此被下架（设置标题含插件名）。本插件当时同样存在同类问题：`createEl("h2", {text: "JEV Inbox Router"})` 既是 `no-manual-html-headings` 的 error，也重复了插件名。
- **方案**：新增 `npm run lint` 并接进 `verify` 与 `ci.yml`；按规则逐项修代码（见 ISS-027~032）。
- **验收**：`npm run verify` 全绿且 lint 0 error；CI 里能看到独立的 Lint 步骤。
- **状态**：已处理（2026-11-05）

## ISS-027（P1，确认缺陷）设置页没有实现 getSettingDefinitions()
- **证据**：`src/settings-tab.ts` 只有命令式的 `display()`；官方规则 `settings-tab/prefer-setting-definitions` 报 warning（商店审查列为 Warning 项）。
- **影响**：1.13+ 的用户在 Obsidian 设置搜索里**搜不到本插件的任何设置项**；商店审查也会因此记一条 Warning。
- **方案**：实现 `getSettingDefinitions()`，`display()` 降为 1.13 以下（minAppVersion 1.5.0）的 fallback。为避免两份 UI 漂移，新增 `src/settings-definitions.ts` 的 RowSink 抽象：设置页每节写成「往 sink 加行」，两条路径共用同一批节实现。
- **验收**：新增 `test/settings-tab.test.ts` 断言两条路径产出的行名集合、分组标题集合、每行控件类型三者一致；反证（删掉一整节 / 让一行不挂控件）能使测试失败。
- **状态**：已处理（2026-11-05）

## ISS-028（P2，确认缺陷）设置页用 createEl("h2"/"h3") 造分组标题
- **证据**：`src/settings-tab.ts` 有 8 处 `root.createEl("h2"/"h3", ...)`；官方规则 `settings-tab/no-manual-html-headings` 是 **error** 级。
- **影响**：商店审查同类项，可能被打回。
- **方案**：改用 `new Setting(root).setName(...).setHeading()`；标题文案统一走 `sectionHeading()`，且**不含插件名**（`"JEV Inbox Router"` → 各节功能名）。
- **验收**：lint 中该规则 0 报告；新增测试断言所有分组标题不含 `settings`/`options`/`general`/插件名。
- **状态**：已处理（2026-11-05）

## ISS-029（P2，技术债）display() 被官方标记 deprecated，但官方规则又要求保留它
- **证据**：`obsidian` 1.13+ 的 d.ts 把 `SettingTab.display()` 标了 `@deprecated`；官方规则 `settings-tab/require-display` 在 minAppVersion < 1.13.0 时**要求**必须有 `display()`（本插件 minAppVersion 是 1.5.0）。同时 `eslint-comments/no-restricted-disable` 禁止用屏蔽注释压掉 `@typescript-eslint/no-deprecated`。
- **影响**：两条官方规则叠加后，「保留 display()」与「不报 deprecated」直接冲突 —— 19 个 warning 的来源。
- **方案**：把命令式渲染体抽到私有方法 `renderImperative()`，`display()` 只做转发；刷新路径改调私有方法，`this.display()` 的调用点全部消失。同 fleet 的 obsidian-folio 已是这个形态。
- **验收**：lint 中 `@typescript-eslint/no-deprecated` 只剩 0 条源码告警（测试文件按规则豁免）。
- **状态**：已处理（2026-11-05）

## ISS-030（P2，技术债）JSON.parse(JSON.stringify(x)) 深拷贝丢失类型安全
- **证据**：`src/settings-tab.ts` 有 5 处 `JSON.parse(JSON.stringify(...))`；`JSON.parse` 返回 `any`，触发 5 个 `no-unsafe-assignment` + 1 个 `no-unsafe-return`。
- **影响**：类型安全丢失；且 JSON 往返会**丢掉值为 `undefined` 的键**（`JSON.stringify` 会把它整个省略）。
- **方案**：新增类型安全的 `deepCopy<T>()`（递归拷贝，保留 `undefined`），放在 `src/settings-definitions.ts`。
- **验收**：lint 相关规则 0 报告；新增 3 个用例（不共享引用 / 保留 undefined / 嵌套拷贝）。
- **状态**：已处理（2026-11-05）

## ISS-031（P3，低风险）builtin-modules 依赖可换成 Node 内置 API
- **证据**：`esbuild.config.mjs` 引入 `builtin-modules` 列出 Node 内置模块给 esbuild external；官方依赖规则 `depend/ban-dependencies` 建议替换（error 级）。
- **影响**：多一个第三方依赖（构建期，不进产物）；且 `builtin-modules` 只有 41 个模块，而 `node:module` 的 `builtinModules` 有 68 个。
- **方案**：改用 `import { builtinModules } from "node:module"`，移除该依赖。两者行为一致（都不带 `node:` 前缀），已实测。
- **验收**：构建通过且产物逐字节不变；`npm audit` 无新增项。
- **状态**：已处理（2026-11-05）

## ISS-032（P2，测试缺口）设置页与接线层零自动化测试
- **证据**：账簿「本轮不做」一节写着「main.ts/modals/settings-tab 无单测 —— 纯接线与 UI 层，现有 vitest 无 jsdom 环境，引 e2e 成本高」。
- **影响**：双轨改造（ISS-027）动的是设置页的全部渲染逻辑，**零测试保护** —— 而这类缺陷在 Obsidian 里不会报错，只表现为「少了一项设置」。
- **方案**：不引 jsdom，而是把 `test/mocks/obsidian.ts` 的 `Setting` 桩升级为**记录名字与挂载的控件**，配合 `__createdSettings` 导出，断言两条渲染路径的产出完全一致。
- **验收**：13 个新用例；3 次反证全部成功（删节 / 不挂控件 / render 返回 Setting 对象）。
- **状态**：已处理（2026-11-05）

## ISS-033（P1，功能不可达）1.13+ 的分类「目标文件夹」下拉框是空的
- **证据**：`src/settings-tab.ts` 的 `this.folders = this.plugin.router.getAllFolders()` 只在 `renderImperative()` 里赋值；`getSettingDefinitions()` 不调它。`folders` 的初值是 `[]`（不是 undefined），所以不报错。
- **影响**：Obsidian 1.13+ 的用户打开设置页，展开任意分类卡片，「目标文件夹」下拉框**只有一个「（根目录）」选项** —— 一个真实文件夹都选不了。分类功能在 1.13+ 上等于不可用。
- **根因**：Obsidian 1.13+ 一旦 `getSettingDefinitions()` 返回非空数组，就**完全不再调用 `display()`**。命令式渲染的输入准备步骤在声明式路径上没有对应实现。
- **方案**：在 `getSettingDefinitions()` 里同步 `this.draft` / `this.folders` / 容器类，与 `renderImperative()` 做同一件事。
- **验收**：新增用例「声明式路径会加载文件夹列表」；反证（移除同步）→ 用例失败。
- **状态**：已处理（2026-11-12）

## ISS-034（P2，视觉缺陷）1.13+ 的设置页响应式布局失效
- **证据**：`containerEl.addClass("jev-settings")` 只在 `renderImperative()` 里调用。`styles.css` 里 `.jev-settings .setting-item` / `.jev-settings .setting-item-control` / `.jev-settings .setting-item-control input` 等规则（平板 768px 断点下的堆叠布局与控件宽度）全部以这个类为前提。
- **影响**：1.13+ 的用户在平板/窄窗口下，设置项不换行、控件不撑满宽度 —— 与 1.13 以下路径观感不同。
- **方案**：同 ISS-033，在声明式路径补上 `addClass("jev-settings")`。
- **验收**：新增用例「容器上有 jev-settings 类」；反证 → 用例失败。
- **状态**：已处理（2026-11-12）

## ISS-035（P2，理解成本）1.13+ 的设置页没有开场说明
- **证据**：`settingsIntro` 段落（说明 JEV 只做分类投递、不改写内容）只在 `renderImperative()` 里通过 `containerEl.createEl` 画出来；声明式路径没有。
- **影响**：1.13+ 的用户打开设置页第一眼看到的是「JEV 接口」分组标题，而不是「这插件会动我的内容吗」的答案 —— 设置页要回答的第一个问题没人回答。
- **方案**：给 sink 增加 `topBlock()`（顶层自定义块，官方类型允许顶层就是一条含 `render` 的定义）；命令式路径的开场说明也改走 `sink.block("settingsIntro", …)`，两条路径共用同一个块名。
- **验收**：新增用例「开场说明在两条路径里都存在」；双轨一致性断言照常通过。
- **状态**：已处理（2026-11-12）

---

## 2026-10-23 批次的实施与验证记录

已处理 ISS-001 ~ ISS-006，改动集中在：`src/types.ts`、`src/router.ts`、`src/main.ts`、`src/settings-normalize.ts`、`src/i18n.ts`、`test/router.test.ts`、`test/settings-normalize.test.ts`、`README.md`、`README.en.md`。

| 项 | 验收依据 |
|---|---|
| ISS-001 | 新增用例「分流后又编辑过笔记时，撤销只挪回位置、不覆盖内容」通过；原「还原内容」用例不回归 |
| ISS-002 | typecheck 过；复用条件收紧为「同一文件 + 目标一致」，否则走手工决策（目标=实际去向） |
| ISS-003 | 新增 2 个用例（脏值退回默认 / 合法 false 不被顶掉）通过 |
| ISS-004 | onunload 触发一次 `persist()`（代码走查；幂等） |
| ISS-005 | README/README.en 用例数改 197、F 类表述改「默认只标记（可配置）」、撤销限制补防覆盖说明 |
| ISS-006 | 新增用例「建议模式写明未移动原因」通过（断言判断块含原因文案） |

整体验证：`npm run verify`（typecheck + vitest 197 用例 + esbuild build）全绿。**未实机在 Obsidian 中加载验证**（环境限制，见账簿「待核实清单」）。

## 本轮不做/不改（记录理由）

- **main.ts/modals/settings-tab 无单测**：纯接线与 UI 层，现有 vitest 无 jsdom 环境，引 e2e 成本高。维持 README 声明 + 手工验证，不做为凑覆盖率的低价值测试。
- **API Key 明文存 data.json**：Obsidian 插件生态惯例（无系统钥匙串 API），README 已声明。不单独造轮子。
- **判断块三样式/位置**：行为有测试且稳定，无用户反馈问题，不动。
- **发外部 API 的隐私边界**：README「已知限制」已如实披露（正文 ≤6000 字会发送）。
