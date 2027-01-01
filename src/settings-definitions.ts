import {
	Setting,
	type SettingDefinition,
	type SettingDefinitionItem,
	type SettingGroupItem,
} from "obsidian";
import { t } from "./i18n";

/**
 * 设置页的声明式定义构建器（Obsidian 1.13+）。
 *
 * 1.13.0 起设置页只走 `getSettingDefinitions()`：Obsidian 自己渲染分组与行，
 * 并把每一项登记进设置搜索。旧版的 `display()` 命令式路径与双轨 sink 已删除。
 *
 * 本文件同时提供两项团队约定：
 *   - 分组标题不含插件名（`sectionHeading` 的注释）；
 *   - `deepCopy` 保留类型的深拷贝（替代 `JSON.parse(JSON.stringify())`）。
 */

/**
 * 分组标题的 i18n 文案键。
 *
 * **刻意不含插件名**：`setName("JEV Inbox Router").setHeading()`
 * 会被商店审查判为 error（标题重复插件名）。
 * 设置页顶部已经显示了插件名。
 */
export const SECTION_KEYS = {
	api: "sectionApi",
	organization: "sectionOrganization",
	categories: "sectionCategories",
	auto: "sectionAuto",
	deletionGate: "sectionDeletionGate",
	block: "sectionBlock",
	statusBar: "sectionStatusBar",
	maintenance: "sectionMaintenance",
} as const;

/** 一个分组标题键的取值范围。 */
export type SectionKey = (typeof SECTION_KEYS)[keyof typeof SECTION_KEYS];

/** 取分组标题的本地化文本。 */
export function sectionHeading(key: SectionKey): string {
	return t(key);
}

/**
 * 深拷贝一个纯 JSON 结构，**保留类型**。
 *
 * 为什么不直接用 `JSON.parse(JSON.stringify(x))`：
 *   - `JSON.parse` 的返回类型是 `any`，赋值给 `CategoryConfig[]` 会触发
 *     `@typescript-eslint/no-unsafe-assignment`（官方 eslint 规则的 error 级）。
 *   - JSON 往返会**丢掉 `undefined` 值**的键，也会把 `Date` 变成字符串。
 */
export function deepCopy<T>(value: T): T {
	// Array.isArray 会把 T 收窄成 any[]，元素类型随之丢失。
	// 先判原始类型再收窄，避免整条链路退化成 any。
	if (Array.isArray(value)) {
		const source = value as unknown[];
		const copy: unknown[] = [];
		for (const item of source) {
			copy.push(deepCopy(item));
		}
		return copy as unknown as T;
	}
	if (value !== null && typeof value === "object") {
		const out: Record<string, unknown> = {};
		for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
			out[key] = deepCopy(item);
		}
		return out as unknown as T;
	}
	return value;
}

/**
 * 声明式设置树构建器。
 *
 * 用法：`heading()` 开一个分组，`row()` 往当前分组加一行标准设置，
 * `block()` 往当前分组加一个自定义块，`topBlock()` 在所有分组之前放一个顶层块。
 */
export interface SettingsBuilder {
	readonly groups: SettingDefinitionItem[];
	heading(key: SectionKey): void;
	row(
		name: string,
		desc: string | DocumentFragment | undefined,
		build: (setting: Setting) => void
	): void;
	block(name: string, build: (container: HTMLElement) => void): void;
	/** 在所有分组**之前**放一个顶层自定义块。 */
	topBlock(name: string, build: (container: HTMLElement) => void, cls?: string): void;
}

/**
 * 自定义块渲染器。
 *
 * **注意 `render` 回调的返回值**：Obsidian 1.13 的声明式渲染器会把
 * `render()` 的返回值当作「行销毁前的清理函数」调用。
 * 如果写成表达式体 `render: (s) => s.addDropdown(...)`，
 * 返回的是 Setting 组件对象 —— Obsidian 会尝试当函数调用并抛
 * `TypeError: t is not a function`，**设置页的子页面永远打不开**。
 *
 * 所以这里一律用大括号体 + 显式 `return undefined`。
 */
function renderBlock(
	name: string,
	build: (container: HTMLElement) => void,
	cls?: string
): SettingDefinition {
	return {
		// 自定义块没有单一可搜的名称，让它进搜索只会匹配出噪声。
		name,
		searchable: false,
		render: (setting: Setting) => {
			// 声明式设置页的 Setting 行是 `settingEl > (infoEl, controlEl)` 的横排布局。
			// 自定义块不能画进 controlEl（会被挤在右侧窄列里）：
			// 让整行退化为块级容器（CSS 隐藏 info/control），内容画进整行宽的 `.jev-block`。
			// update() 会复用同一个 settingEl 重新执行 render：先清掉上一次自建的块，
			// 否则每次交互都会再追加一份（旧状态残留）。
			for (const old of Array.from(setting.settingEl.querySelectorAll(".jev-block"))) {
				old.remove();
			}
			setting.settingEl.addClass("jev-block-setting");
			// cls 打在**行**上（不是内容上）—— 布局规则要作用在这一行本身。
			if (cls) setting.settingEl.addClass(cls);
			setting.infoEl.empty();
			const block = setting.settingEl.createDiv({ cls: "jev-block" });
			build(block);
			return undefined;
		},
	};
}

export function createSettingsBuilder(): SettingsBuilder {
	const groups: SettingDefinitionItem[] = [];
	// 当前分组。items 在官方类型里是可选的，但**我们总是填它**，
	// 所以这里单独记一份 items 引用，避免每次 push 都做可选性判断。
	let currentItems: SettingGroupItem[] | null = null;

	return {
		groups,
		topBlock(name, build, cls) {
			// 顶层块直接作为数组的一项，渲染成「所有分组上方的一行」。
			groups.push(renderBlock(name, build, cls));
		},
		heading(key) {
			const items: SettingGroupItem[] = [];
			currentItems = items;
			groups.push({
				type: "group",
				heading: sectionHeading(key),
				items,
			});
		},
		row(name, desc, build) {
			if (!currentItems) return;
			currentItems.push({
				name,
				desc,
				render: (setting: Setting) => {
					build(setting);
					return undefined;
				},
			});
		},
		block(name, build) {
			if (!currentItems) return;
			currentItems.push(renderBlock(name, build));
		},
	};
}

/**
 * 在自定义块的容器里画一行标准设置行。
 *
 * 分类卡片的展开区是自定义 DOM，但其中的每一项仍是 Obsidian 的标准 Setting 行
 * （与设置页其他行同一种控件、同一套键盘可达性）。
 */
export function addSettingRow(
	root: HTMLElement,
	name: string,
	desc: string | undefined,
	build: (setting: Setting) => void
): Setting {
	const setting = new Setting(root).setName(name);
	if (desc) setting.setDesc(desc);
	build(setting);
	return setting;
}
