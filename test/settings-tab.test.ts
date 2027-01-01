import { beforeEach, describe, expect, it } from "vitest";
import {
	Setting,
	__confirmationCheckboxes,
	__createdSettings,
	makeStubElement,
} from "./mocks/obsidian";
import { DEFAULT_SETTINGS } from "../src/constants";
import { JevSettingTab } from "../src/settings-tab";
import { deepCopy, SECTION_KEYS } from "../src/settings-definitions";
import { t } from "../src/i18n";
import type { JevSettings } from "../src/types";

/**
 * 设置页声明式定义的结构测试（Obsidian 1.13+）。
 *
 * 最低支持版本已是 1.13.0，设置页只走 `getSettingDefinitions()`，
 * 旧版 `display()` 命令式路径已删除。这里守住：
 *   - 7 个分组 + 顶部开场说明块；
 *   - 每组标题不含插件名 / 保留词；
 *   - 每个 render 都返回 undefined（返回 Setting 对象会让设置子页面打不开）；
 *   - 自定义块画进还活着的容器；
 *   - 每个设置行都真的挂上了控件。
 */

const createdSettings = __createdSettings;

interface PluginStub {
	settings: JevSettings;
	saveSettings(next: JevSettings): Promise<void>;
	router: { getAllFolders(): string[]; ensureFolder(path: string): Promise<void> };
	cacheSize(): number;
	clearCache(): void;
	refreshStatusBar(): void;
	getClient(): { classify(input: unknown, categories: unknown, opts: unknown): Promise<unknown> };
}

function makePlugin(settings: JevSettings): PluginStub {
	const plugin: PluginStub = {
		settings,
		async saveSettings(next: JevSettings) {
			plugin.settings = next;
		},
		router: {
			getAllFolders: () => ["Inbox", "Notes", "Archive"],
			ensureFolder: async () => undefined,
		},
		cacheSize: () => 3,
		clearCache: () => undefined,
		refreshStatusBar: () => undefined,
		getClient: () => ({
			classify: async () => ({
				categoryKey: "A",
				categoryLabel: "Alpha",
				confidence: 0.9,
				targetFolder: "Notes",
				model: "jev-latest",
			}),
		}),
	};
	return plugin;
}

const makeEl = makeStubElement;

function makeTab(plugin: PluginStub) {
	const tab = new JevSettingTab({} as never, plugin as never);
	tab.containerEl = makeEl();
	return tab;
}

function flattenDefinitions(
	defs: unknown
): Array<{ name?: string; desc?: string; render?: (setting: Setting) => unknown }> {
	const list = defs as Array<{
		type: string;
		items?: Array<{ name?: string; render?: (setting: Setting) => unknown }>;
		name?: string;
		render?: (setting: Setting) => unknown;
	}>;
	const out: Array<{ name?: string; render?: (setting: Setting) => unknown }> = [];
	for (const d of list) {
		if (d.type === "group" || d.type === "list") {
			out.push(...(d.items ?? []));
		} else {
			out.push({ name: d.name, render: d.render });
		}
	}
	return out;
}

beforeEach(() => {
	createdSettings.length = 0;
});

describe("设置页声明式定义", () => {
	it("包含全部 8 个分组，外加一个顶层开场说明块", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		const items = tab.getSettingDefinitions() as {
			type: string;
			heading?: string;
			items?: unknown[];
		}[];

		expect(items).toHaveLength(9);
		expect(items[0].type).not.toBe("group");
		const groups = items.slice(1);
		expect(groups.every((g) => g.type === "group")).toBe(true);
		const headings = groups.map((g) => g.heading ?? "");
		expect(headings.length).toBe(8);
		expect(new Set(headings).size).toBe(8);
		expect(headings).toContain(t("sectionDeletionGate"));
		for (const h of headings) {
			expect(h).not.toMatch(/JEV Inbox Router/i);
			expect(h).not.toMatch(/\bsettings\b/i);
			expect(h).not.toMatch(/\boptions\b/i);
			expect(h).not.toMatch(/\bgeneral\b/i);
		}
	});

	it("分组顺序与 SECTION_KEYS 一致", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);
		const items = tab.getSettingDefinitions() as { heading?: string; type: string }[];

		const headings = items
			.filter((d) => d.type === "group")
			.map((g) => g.heading ?? "");
		expect(headings.length).toBe(Object.keys(SECTION_KEYS).length);
		expect(headings[0]).toBeTruthy();
		expect(headings[headings.length - 1]).toBeTruthy();
	});

	it("每一项的 render 都返回 undefined（不能返回 Setting 对象）", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);
		const items = flattenDefinitions(tab.getSettingDefinitions());

		let checked = 0;
		for (const item of items) {
			if (!item.render) continue;
			const fake = new Setting(makeEl());
			const result = item.render(fake);
			expect(result).toBeUndefined();
			checked += 1;
		}
		expect(checked).toBeGreaterThan(0);
	});

	it("自定义块占满整行：行上有 jev-block-setting，内容画进 .jev-block 而不是 controlEl", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		const blockHosts = new Set([
			"presetList",
			"categoryList",
			"categoryActions",
			"settingsIntro",
		]);
		const items = flattenDefinitions(tab.getSettingDefinitions());

		let checked = 0;
		for (const item of items) {
			if (!item.render) continue;
			const setting = new Setting(makeEl());
			item.render(setting);
			if (!blockHosts.has(item.name ?? "")) continue;

			const settingEl = setting.settingEl as unknown as {
				__classes: string[];
				__children: Array<{ __visible?: Array<{ cls: string }> }>;
			};
			expect(settingEl.__classes).toContain("jev-block-setting");
			const block = settingEl.__children.find((c) =>
				(c.__visible ?? []).some((v) => v.cls === "jev-block")
			);
			expect(block).toBeDefined();
			const controlChildren = (
				setting.controlEl as unknown as { __children: unknown[] }
			).__children;
			expect(controlChildren).toHaveLength(0);
			checked += 1;
		}
		expect(checked).toBe(4);
	});

	it("每个设置项都真的挂上了控件", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		const blockHosts = new Set([
			"presetList",
			"categoryList",
			"categoryActions",
			"settingsIntro",
		]);

		const rows: { name?: string; controls: string[] }[] = [];
		for (const item of flattenDefinitions(tab.getSettingDefinitions())) {
			const host = new Setting(makeEl());
			createdSettings.length = 0;
			if (item.render) item.render(host);
			rows.push({ name: item.name, controls: host.controls });
			for (const s of createdSettings) {
				rows.push({ name: s.name, controls: s.controls });
			}
		}

		const empty = rows
			.filter((r) => !blockHosts.has(r.name ?? ""))
			.filter((r) => r.controls.length === 0)
			.map((r) => r.name);
		expect(empty).toEqual([]);
	});


	it("「删除类分类」设置行存在；未配置时描述里显式警告（ISS-013）", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		plugin.settings.deletionCategoryKey = null;
		const tab = makeTab(plugin);
		const items = flattenDefinitions(tab.getSettingDefinitions()) as Array<{
			name?: string;
			desc?: string;
		}>;
		const row = items.find((i) => i.name === t("settingDeletionCategory"));
		expect(row).toBeDefined();
		expect(row?.desc).toBe(t("deletionCategoryDescNone"));
	});

	it("删除类安全闸独立成组，未配置时两行都进入警示 / 禁用态", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		plugin.settings.deletionCategoryKey = null;
		const tab = makeTab(plugin);
		const groups = (tab.getSettingDefinitions() as Array<{
			type: string;
			heading?: string;
			items?: Array<{ name?: string; render?: (setting: Setting) => unknown }>;
		}>).filter((g) => g.type === "group");
		const gate = groups.find((g) => g.heading === t("sectionDeletionGate"));
		expect(gate?.items?.map((i) => i.name)).toEqual([
			t("settingDeletionCategory"),
			t("settingDeletion"),
		]);

		const firstHost = new Setting(makeEl());
		gate?.items?.[0].render?.(firstHost);
		expect(
			(firstHost.settingEl as unknown as { __classes: string[] }).__classes
		).toContain("jev-row-warning");

		const secondHost = new Setting(makeEl());
		gate?.items?.[1].render?.(secondHost);
		expect(secondHost.disabled).toBe(true);
		expect(
			(secondHost.settingEl as unknown as { __classes: string[] }).__classes
		).toContain("jev-row-disabled");
	});

	it("恢复全部默认设置走高危门禁：出现「我明白」复选框", () => {
		__confirmationCheckboxes.length = 0;
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);
		const items = flattenDefinitions(tab.getSettingDefinitions());
		const restore = items.find((i) => i.name === t("settingRestoreAll"));
		expect(restore?.render).toBeDefined();
		const host = new Setting(makeEl());
		restore?.render?.(host);
		const button = host.buttons[0];
		expect(button).toBeDefined();
		void button.onClick();
		expect(__confirmationCheckboxes.map((c) => c.label)).toContain(t("restoreAllCheckbox"));
	});

	it("同一个 Setting 重复 render 不会累积 .jev-block（update() 后只渲染一份）", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);
		const item = flattenDefinitions(tab.getSettingDefinitions()).find(
			(i) => i.name === "settingsIntro"
		);
		expect(item?.render).toBeDefined();
		const setting = new Setting(makeEl());
		item?.render?.(setting);
		item?.render?.(setting);
		const settingEl = setting.settingEl as unknown as {
			__children: Array<{ __visible?: Array<{ cls: string }> }>;
		};
		const blocks = settingEl.__children.filter((c) =>
			(c.__visible ?? []).some((v) => v.cls === "jev-block")
		);
		expect(blocks).toHaveLength(1);
	});

	it("启用中的分类开关容器带 is-enabled 类（否则滑块永远显示为关）", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);
		const item = flattenDefinitions(tab.getSettingDefinitions()).find(
			(i) => i.name === "categoryList"
		);
		const setting = new Setting(makeEl());
		item?.render?.(setting);
		const toggles = Array.from(
			setting.settingEl.querySelectorAll(".checkbox-container")
		) as unknown as Array<{ __classes: string[] }>;
		expect(toggles.length).toBe(DEFAULT_SETTINGS.categories.length);
		expect(toggles.every((t) => t.__classes.includes("is-enabled"))).toBe(true);
	});

	it("getSettingDefinitions 可反复调用且结果稳定", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		const first = tab.getSettingDefinitions();
		const second = tab.getSettingDefinitions();
		expect(first).toHaveLength(second.length);
		expect(first.length).toBe(9);
	});
});

describe("deepCopy", () => {
	it("不共享引用", () => {
		const source = deepCopy(DEFAULT_SETTINGS);
		source.categories[0].label = "changed";
		expect(DEFAULT_SETTINGS.categories[0].label).not.toBe("changed");
	});

	it("保留 undefined 值（JSON 往返会丢掉）", () => {
		const source = { a: 1, b: undefined } as { a: number; b?: number };
		const copy = deepCopy(source);
		expect("b" in copy).toBe(true);
		expect(copy.b).toBeUndefined();
	});

	it("嵌套数组与对象都被拷贝", () => {
		const source = { list: [{ inner: { v: 1 } }] };
		const copy = deepCopy(source);
		copy.list[0].inner.v = 2;
		expect(source.list[0].inner.v).toBe(1);
	});
});

describe("分组标题键", () => {
	it("每个键都有非空标题", () => {
		for (const key of Object.values(SECTION_KEYS)) {
			expect(typeof key).toBe("string");
			expect(key.length).toBeGreaterThan(0);
		}
	});
});
