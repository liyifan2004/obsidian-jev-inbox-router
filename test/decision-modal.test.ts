/**
 * 判断详情弹窗与「换个去向」选择器的可见内容守卫。
 *
 * Wave 2 的两条硬要求：
 *   - 判断弹窗必须显示被判断的笔记（文件名 + 路径），`file` 为空时禁用动作；
 *   - 判据（送给模型的说明）必须可见可复制；换个去向里也必须有判据。
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
	TFile,
	__createdSettings,
	collectVisibleContent,
	makeStubElement,
} from "./mocks/obsidian";
import {
	CategoryPickerModal,
	JevDecisionModal,
} from "../src/modals";
import { DEFAULT_SETTINGS } from "../src/constants";
import { deepCopy } from "../src/settings-definitions";
import { t } from "../src/i18n";
import type { JevSettings, RouterDecision } from "../src/types";

function makeDecision(overrides: Partial<RouterDecision> = {}): RouterDecision {
	return {
		categoryKey: "B",
		categoryLabel: "产品灵感",
		targetFolder: "腾讯-产品",
		confidence: 0.52,
		modelConfidence: 0.61,
		margin: 2.6,
		ranking: [
			{ key: "B", label: "产品灵感", short: "灵感", color: "#FF8A3D", p: 0.52 },
			{ key: "A", label: "永久知识", short: "知识", color: "#4C8DFF", p: 0.2 },
			{ key: "C", label: "待研究", short: "研究", color: "#9B8CFF", p: 0 },
		],
		valueIndex: 2,
		valueLevels: ["a", "b", "c", "d"],
		model: "jev-latest",
		at: 1735689600000,
		usage: { input_tokens: 1200 },
		...overrides,
	};
}

beforeEach(() => {
	__createdSettings.length = 0;
});

describe("JevDecisionModal", () => {
	async function openModal(options: {
		decision?: RouterDecision;
		file?: TFile | null;
		settings?: JevSettings;
	}) {
		const modal = new JevDecisionModal(
			{} as never,
			options.decision ?? makeDecision(),
			options.settings ?? deepCopy(DEFAULT_SETTINGS),
			{
				moveToFolder: () => undefined,
				pickOther: () => undefined,
				reroute: () => undefined,
				removeBlock: () => undefined,
			},
			options.file ?? null
		);
		modal.contentEl = makeStubElement();
		modal.titleEl = makeStubElement();
		await modal.onOpen();
		return { modal, visible: collectVisibleContent(modal.contentEl) };
	}

	it("显示被判断的笔记名与路径，以及判据说明", async () => {
		const file = new TFile();
		file.basename = "周会记录";
		file.path = "Inbox/周会记录.md";
		const settings = deepCopy(DEFAULT_SETTINGS);
		const criteria = settings.categories.find((c) => c.key === "B")?.description ?? "";
		expect(criteria).not.toBe("");

		const { visible } = await openModal({ file, settings });
		const text = visible.join("\n");
		expect(text).toContain("周会记录");
		expect(text).toContain("Inbox/周会记录.md");
		expect(text).toContain(t("decisionCriteriaLabel"));
		expect(text).toContain(criteria);
		expect(text).toContain(t("decisionCriteriaCopy"));
		expect(text).toContain(t("gatePassed"));
		// 中危动作独立成行，不藏在 ⋯ 菜单里
		expect(text).toContain(t("menuRemoveBlock"));
		const actions = __createdSettings.find((s) => s.controls.includes("button"));
		expect(actions?.buttons.map((b) => b.text)).toContain(t("btnStay"));
	});

	it("尾注不再外露 input tokens 与自报置信", async () => {
		const file = new TFile();
		file.basename = "A";
		file.path = "Inbox/A.md";
		const { visible } = await openModal({ file });
		const text = visible.join("\n");
		expect(text).not.toContain("1200");
		expect(text).not.toContain("input tokens");
		expect(text).not.toContain("自报置信");
	});

	it("未过门槛时显示具体原因（带状态徽标）", async () => {
		const file = new TFile();
		file.basename = "A";
		file.path = "Inbox/A.md";
		const { visible } = await openModal({
			file,
			decision: makeDecision({ confidence: 0.2 }),
		});
		expect(visible.join("\n")).toContain(
			t("gateConfidenceLow", { p: 20, threshold: 40 })
		);
	});

	it("0% 的分类不画填充条", async () => {
		const { modal } = await openModal({ file: null });
		const rows = (
			modal.contentEl as unknown as {
				querySelectorAll(selector: string): Array<{ __classes: string[] }>;
			}
		).querySelectorAll(".jev-prob-row");
		expect(rows.length).toBe(3);
		expect(rows[2].__classes).toContain("is-zero");
	});

	it("file 为空：提示笔记已不在库中，CTA 与「换个去向」被禁用", async () => {
		const { visible } = await openModal({ file: null });
		expect(visible.join("\n")).toContain(t("decisionNoteMissing"));
		const actions = __createdSettings.find((s) => s.controls.includes("button"));
		expect(actions).toBeDefined();
		const disabled = actions?.buttons.filter((b) => b.disabled).map((b) => b.text) ?? [];
		expect(disabled).toContain(t("btnOther"));
	});
});

describe("CategoryPickerModal", () => {
	async function openPicker(options: {
		categories?: JevSettings["categories"];
		currentKey?: string | null;
		deletionKey?: string | null;
	}) {
		const modal = new CategoryPickerModal(
			{} as never,
			options.categories ?? deepCopy(DEFAULT_SETTINGS).categories,
			{
				currentKey: options.currentKey ?? null,
				deletionKey: options.deletionKey ?? null,
				noteName: "周会记录",
				notePath: "Inbox/周会记录.md",
				onChoose: () => undefined,
				onOpenSettings: () => undefined,
			}
		);
		modal.contentEl = makeStubElement();
		modal.titleEl = makeStubElement();
		await modal.onOpen();
		return { modal, visible: collectVisibleContent(modal.contentEl) };
	}

	it("每行带判据首句，标出原判，删除类带警示，并显示被移动的笔记", async () => {
		const settings = deepCopy(DEFAULT_SETTINGS);
		const { visible } = await openPicker({
			categories: settings.categories,
			currentKey: "B",
			deletionKey: "F",
		});
		const text = visible.join("\n");
		expect(text).toContain(t("pickerMovingPrefix"));
		expect(text).toContain("周会记录");
		expect(text).toContain("Inbox/周会记录.md");
		expect(text).toContain(settings.categories[1].description);
		expect(text).toContain(t("pickerOriginalTag"));
		expect(text).toContain(t("pickerDeletionNotice"));
	});

	it("空态按「没有分类」与「全部停用」分叉，并给出主行动", async () => {
		const empty = await openPicker({ categories: [] });
		expect(empty.visible.join("\n")).toContain(t("pickerEmptyNone"));
		expect(empty.visible.join("\n")).toContain(t("pickerOpenSettings"));
		expect(empty.visible.join("\n")).toContain(t("pickerMovingPrefix"));

		const disabled = deepCopy(DEFAULT_SETTINGS).categories.map((c) => ({
			...c,
			enabled: false,
		}));
		const allOff = await openPicker({ categories: disabled });
		expect(allOff.visible.join("\n")).toContain(
			t("pickerEmptyDisabled", { count: disabled.length })
		);
		expect(allOff.visible.join("\n")).toContain(t("pickerOpenSettings"));
	});
});
