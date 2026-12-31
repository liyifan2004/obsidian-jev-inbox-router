/**
 * 设置页的**可见内容**守卫。
 *
 * 结构断言（test/settings-tab.test.ts）只看 Setting 行；
 * 往容器里 `createEl("p", { text })` 画出来的说明段落不挂 Setting 控件，
 * 只靠结构断言查不出来。这里断言用户能读到的文字确实存在。
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
	Setting,
	__createdSettings,
	collectVisibleContent,
	makeStubElement,
} from "./mocks/obsidian";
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

function declarativeContent(tab: JevSettingTab): string[] {
	const out: string[] = [];
	for (const item of flattenDefinitions(tab.getSettingDefinitions())) {
		if (!item.render) continue;
		const setting = new Setting(makeStubElement());
		item.render(setting);
		// 自定义块画进整行宽的 .jev-block（settingEl 的子节点）；标准行仍在 infoEl/controlEl
		out.push(...collectVisibleContent(setting.settingEl));
	}
	return out;
}

beforeEach(() => {
	__createdSettings.length = 0;
});

describe("设置页可见内容", () => {
	it("开场说明段落存在", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		const paragraphs = declarativeContent(tab).filter((c) => c.startsWith("p|"));
		expect(paragraphs.length).toBeGreaterThanOrEqual(1);
		expect(paragraphs[0]).toContain("JEV");
	});

	it("各节的说明段落都存在", () => {
		const plugin = makePlugin(deepCopy(DEFAULT_SETTINGS));
		const tab = makeTab(plugin);

		const hints = declarativeContent(tab).filter((c) => c.startsWith("p|"));
		expect(hints.length).toBeGreaterThanOrEqual(3);
	});
});
