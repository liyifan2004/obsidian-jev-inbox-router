import { DEFAULT_SETTINGS } from "./constants";
import type { BlockPlacement, BlockStyle, CategoryConfig, DeletionHandling, JevSettings, WatchScope } from "./types";

/**
 * 把磁盘上读到的设置补齐成一份完整可用的 JevSettings。
 *
 * data.json 是用户可以手改的，插件升级也会带来新字段，
 * 因此：缺的补默认值、坏的退回默认值、永远不修改出厂常量。
 *
 * 输入按「不可信」处理：字段可以缺失、类型可以不对，分类也可以只写一半。
 */

/** 输入侧的分类：允许只写部分字段 */
export type RawCategory = Partial<CategoryConfig>;

/** 输入侧的设置：分类允许半成品，其余字段允许缺失 */
export type RawSettings = Partial<Omit<JevSettings, "categories">> & {
	categories?: RawCategory[];
};

/** 数值字段：必须是有限的非负数，否则退回默认值 */
function num(value: unknown, fallback: number): number {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return fallback;
	return value;
}

function text(value: unknown, fallback: string): string {
	if (typeof value !== "string") return fallback;
	return value.trim() === "" ? fallback : value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return allowed.includes(value as T) ? (value as T) : fallback;
}

/** 布尔字段：必须真的是布尔值（data.json 手改可能写成 "false" / 0 / 1），否则退回默认值 */
function bool(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

export function normalizeCategory(raw: RawCategory | null | undefined): CategoryConfig {
	const source = raw ?? {};
	const key = typeof source.key === "string" && source.key ? source.key : "?";
	const fallback = DEFAULT_SETTINGS.categories.find((c) => c.key === key);

	return {
		key,
		label: typeof source.label === "string" && source.label ? source.label : (fallback?.label ?? key),
		short:
			typeof source.short === "string" && source.short
				? source.short
				: (fallback?.short ?? source.label ?? key),
		description:
			typeof source.description === "string"
				? source.description
				: (fallback?.description ?? ""),
		folder: typeof source.folder === "string" ? source.folder : (fallback?.folder ?? ""),
		tag: typeof source.tag === "string" ? source.tag : (fallback?.tag ?? ""),
		enabled: source.enabled !== false,
		color:
			typeof source.color === "string" && source.color ? source.color : (fallback?.color ?? "#7F8C99"),
	};
}

/**
 * 旧数据的删除类迁移：按旧启发式（已启用的 key = F，或标签含删除/delete）
 * 推断一次，之后一律以显式的 deletionCategoryKey 为准。
 */
function inferLegacyDeletionKey(categories: CategoryConfig[]): string | null {
	const active = categories.filter((c) => c.enabled);
	const byKey = active.find((c) => c.key === "F");
	if (byKey) return byKey.key;
	const byLabel = active.find((c) => /删除|delete/i.test(c.label));
	return byLabel ? byLabel.key : null;
}

function defaultCategories(): CategoryConfig[] {
	return DEFAULT_SETTINGS.categories.map((c) => ({ ...c }));
}

export function normalizeSettings(raw: RawSettings | null | undefined): JevSettings {
	// raw 来自 data.json，运行时可能是任意形状；
	// 下面的 normalizeCategory / bool / oneOf 逐字段兜底，不需要整体断言。
	const source: RawSettings = raw ?? {};

	const categories =
		Array.isArray(source.categories) && source.categories.length > 0
			? source.categories.map((c) => normalizeCategory(c))
			: defaultCategories();

	const inboxFolders =
		Array.isArray(source.inboxFolders) && source.inboxFolders.length > 0
			? source.inboxFolders.map((f) => String(f))
			: [...DEFAULT_SETTINGS.inboxFolders];

	const merged: JevSettings = {
		...DEFAULT_SETTINGS,
		...source,
		categories,
		inboxFolders,
	};

	merged.apiKey = typeof merged.apiKey === "string" ? merged.apiKey : "";
	merged.apiUrl = text(merged.apiUrl, DEFAULT_SETTINGS.apiUrl);
	merged.model = text(merged.model, DEFAULT_SETTINGS.model);

	merged.minChars = num(merged.minChars, DEFAULT_SETTINGS.minChars);
	merged.autoRouteDelayMs = num(merged.autoRouteDelayMs, DEFAULT_SETTINGS.autoRouteDelayMs);
	merged.confidenceThreshold = num(
		merged.confidenceThreshold,
		DEFAULT_SETTINGS.confidenceThreshold
	);
	merged.marginThreshold = num(merged.marginThreshold, DEFAULT_SETTINGS.marginThreshold);
	merged.statusBarClearMs = num(merged.statusBarClearMs, DEFAULT_SETTINGS.statusBarClearMs);
	merged.cacheMinutes = num(merged.cacheMinutes, DEFAULT_SETTINGS.cacheMinutes);

	// 布尔字段全部按「不可信输入」校验，脏值一律退回默认值
	merged.autoRouteEnabled = bool(merged.autoRouteEnabled, DEFAULT_SETTINGS.autoRouteEnabled);
	merged.autoRouteRequireConfirm = bool(
		merged.autoRouteRequireConfirm,
		DEFAULT_SETTINGS.autoRouteRequireConfirm
	);
	merged.lowValueEnabled = bool(merged.lowValueEnabled, DEFAULT_SETTINGS.lowValueEnabled);
	merged.blockEnabled = bool(merged.blockEnabled, DEFAULT_SETTINGS.blockEnabled);
	merged.blockShowProbabilities = bool(
		merged.blockShowProbabilities,
		DEFAULT_SETTINGS.blockShowProbabilities
	);
	merged.writeFrontmatter = bool(merged.writeFrontmatter, DEFAULT_SETTINGS.writeFrontmatter);
	merged.statusBarEnabled = bool(merged.statusBarEnabled, DEFAULT_SETTINGS.statusBarEnabled);

	merged.watchScope = oneOf<WatchScope>(
		merged.watchScope,
		["inbox", "vault"],
		DEFAULT_SETTINGS.watchScope
	);
	merged.deletionHandling = oneOf<DeletionHandling>(
		merged.deletionHandling,
		["mark", "move", "ignore"],
		DEFAULT_SETTINGS.deletionHandling
	);
	// ---- 迁移：显式「删除类」配置（ISS-013） ----
	// 显式给了字符串或 null 就照用；旧数据缺这个字段时才按旧启发式推断一次，
	// 推断不出则为 null，路由时会显式提示用户去设置里指定。
	const rawDeletionKey = (source as Record<string, unknown>).deletionCategoryKey;
	if (typeof rawDeletionKey === "string") {
		merged.deletionCategoryKey = rawDeletionKey.trim() === "" ? null : rawDeletionKey;
	} else if (rawDeletionKey === null) {
		merged.deletionCategoryKey = null;
	} else {
		merged.deletionCategoryKey = inferLegacyDeletionKey(categories);
	}

	merged.blockPlacement = oneOf<BlockPlacement>(
		merged.blockPlacement,
		["top", "bottom"],
		DEFAULT_SETTINGS.blockPlacement
	);
	merged.blockStyle = oneOf<BlockStyle>(
		merged.blockStyle,
		["callout", "details", "quote"],
		DEFAULT_SETTINGS.blockStyle
	);

	// ---- 迁移：v0.2 新增字段（向后兼容，缺的按旧语义补齐） ----

	// indexFolder 缺失时取旧的多收件箱配置的第一项，再不行取 "Inbox"
	merged.indexFolder = text(
		source.indexFolder,
		text(inboxFolders[0], DEFAULT_SETTINGS.indexFolder)
	);

	// moveOnJudge 缺失时沿用旧字段 autoRouteEnabled：
	// 老用户开了自动分流 = 升级前就会移动文件，不能因为升级悄悄变成只给建议
	merged.moveOnJudge =
		typeof source.moveOnJudge === "boolean"
			? source.moveOnJudge
			: source.autoRouteEnabled === true;

	// 应用预设前的快照；缺失或类型不对时视为没有快照
	merged.previousCategories = Array.isArray(source.previousCategories)
		? source.previousCategories.map((c) => normalizeCategory(c as RawCategory))
		: null;

	return merged;
}
