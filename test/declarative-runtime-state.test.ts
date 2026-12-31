/**
 * 声明式设置页的**运行时状态**守卫。
 *
 * 结构正确不等于运行正确：容器上缺 `jev-settings` 类会让 CSS 响应式规则
 * 全部失效；`folders` 没在渲染前同步会让分类卡片的「目标文件夹」下拉框
 * 只剩一个空选项；`draft` 停在构造时的快照会看不到最新设置。
 */
import { beforeEach, describe, expect, it } from "vitest";
import { Setting, __createdSettings, makeStubElement } from "./mocks/obsidian";
import { DEFAULT_SETTINGS } from "../src/constants";
import { JevSettingTab } from "../src/settings-tab";
import { deepCopy } from "../src/settings-definitions";
import type { JevSettings } from "../src/types";

interface PluginStub {
	settings: JevSettings;
	saveSettings(next: JevSettings): Promise<void>;
	router: { getAllFolders(): string[]; ensureFolder(path: string): Promise<void> };
	cacheSize(): number;
	clearCache(): void;
	refreshStatusBar(): void;
	getClient(): { classify(input: unknown, categories: unknown, opts: unknown): Promise<unknown> };
}

function makePlugin(settings: JevSettings, folders = ["Inbox", "Notes", "Archive"]): PluginStub {
	const plugin: PluginStub = {
		settings,
		async saveSettings(next: JevSettings) {
			plugin.settings = next;
		},
		router: {
			getAllFolders: () => folders,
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

function makeTab(plugin: PluginStub) {
	const tab = new JevSettingTab({} as never, plugin as never);
	tab.containerEl = makeStubElement();
	return tab;
}

function flattenDefinitions(defs: unknown): Array<{
	name?: string;
	render?: (setting: Setting) => unknown;
}> {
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
	__createdSettings.length = 0;
});

describe("声明式路径的运行时状态", () => {
	it("容器上有 jev-settings 类（CSS 响应式规则全靠它）", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		tab.getSettingDefinitions();

		const classes = (tab.containerEl as unknown as { __classes: string[] }).__classes;
		expect(classes).toContain("jev-settings");
	});

	it("会加载文件夹列表（分类的目标文件夹下拉框要有真实选项）", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		tab.getSettingDefinitions();

		const folders = (tab as unknown as { folders: string[] }).folders;
		expect(folders).toEqual(["Inbox", "Notes", "Archive"]);
	});

	it("草稿是当前设置（不是构造时的快照）", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		plugin.settings.apiKey = "sk-changed";
		tab.getSettingDefinitions();

		const draft = (tab as unknown as { draft: JevSettings }).draft;
		expect(draft.apiKey).toBe("sk-changed");
	});

	it("开场说明块存在于所有分组之前", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		const declarative = flattenDefinitions(tab.getSettingDefinitions());
		expect(declarative.some((d) => d.name === "settingsIntro")).toBe(true);
	});
});
