import { describe, expect, it } from "vitest";
import { t } from "../src/i18n";
import {
	evaluateGate,
	isDeletionDecision,
	isInInboxPath,
	isTooShort,
	normalizeFolder,
	resolveDeletionKey,
	statusViewForRoute,
	statusViewForSuggestion,
} from "../src/rules";
import { makeDecision, makeSettings } from "./helpers/fixtures";

/** 分类短名随数据层语言走，测试按 settings 取值，保证语言无关 */
function shortOf(key: string): string {
	return makeSettings().categories.find((c) => c.key === key)!.short;
}

describe("evaluateGate", () => {
	it("置信度与领先优势都达标时放行", () => {
		const gate = evaluateGate(makeDecision(), makeSettings());
		expect(gate.passed).toBe(true);
		expect(gate.reason).toBeUndefined();
	});

	it("置信度不足时拦下，并说明差在哪", () => {
		const gate = evaluateGate(makeDecision({ confidence: 0.3 }), makeSettings());
		expect(gate.passed).toBe(false);
		expect(gate.reason).toBe(t("gateConfidenceLow", { p: 30, threshold: 40 }));
	});

	it("领先优势不足时拦下，即使置信度达标", () => {
		const gate = evaluateGate(
			makeDecision({ confidence: 0.5, margin: 1.05 }),
			makeSettings()
		);
		expect(gate.passed).toBe(false);
		expect(gate.reason).toContain("1.05");
	});

	it("刚好等于门槛时放行（门槛是含端点的下限）", () => {
		const settings = makeSettings({ confidenceThreshold: 0.48, marginThreshold: 1.41 });
		const decision = makeDecision({ confidence: 0.48, margin: 1.412 });
		expect(evaluateGate(decision, settings).passed).toBe(true);
	});

	it("只有一个候选（margin 为无穷）时不受领先优势门槛影响", () => {
		const decision = makeDecision({ margin: Number.POSITIVE_INFINITY });
		expect(evaluateGate(decision, makeSettings()).passed).toBe(true);
	});

	it("门槛可配置：调高后同样的判断会被拦下", () => {
		const strict = makeSettings({ confidenceThreshold: 0.6 });
		expect(evaluateGate(makeDecision(), strict).passed).toBe(false);
	});
});

describe("resolveDeletionKey", () => {
	it("默认配置显式指向 F", () => {
		expect(resolveDeletionKey(makeSettings())).toBe("F");
	});

	it("用户自建的「垃圾」类只要显式配置就能被识别（ISS-013）", () => {
		const settings = makeSettings({
			deletionCategoryKey: "X",
			categories: [
				...makeSettings().categories.filter((c) => c.key !== "F"),
				{
					key: "X",
					label: "垃圾",
					short: "垃圾",
					description: "",
					folder: "归档",
					tag: "",
					enabled: true,
					color: "#FF5C5C",
				},
			],
		});
		expect(resolveDeletionKey(settings)).toBe("X");
	});

	it("未配置（null）时返回 null，不再按标签猜", () => {
		const settings = makeSettings();
		settings.deletionCategoryKey = null;
		settings.categories = settings.categories.map((c) =>
			c.key === "E" ? { ...c, label: "应该删除" } : c
		);
		expect(resolveDeletionKey(settings)).toBeNull();
	});

	it("配置的分类被禁用时返回 null", () => {
		const settings = makeSettings();
		settings.categories = settings.categories.map((c) =>
			c.key === "F" ? { ...c, enabled: false } : c
		);
		expect(resolveDeletionKey(settings)).toBeNull();
	});

	it("配置的分类已不存在时返回 null", () => {
		const settings = makeSettings({ deletionCategoryKey: "Z" });
		expect(resolveDeletionKey(settings)).toBeNull();
	});
});

describe("isDeletionDecision", () => {
	it("判为 F 时成立", () => {
		const decision = makeDecision({ categoryKey: "F", categoryLabel: "应该删除" });
		expect(isDeletionDecision(decision, makeSettings())).toBe(true);
	});

	it("普通分类不成立", () => {
		expect(isDeletionDecision(makeDecision(), makeSettings())).toBe(false);
	});

	it("没有删除分类时永远不成立", () => {
		const settings = makeSettings();
		settings.categories = settings.categories.filter((c) => c.key !== "F");
		const decision = makeDecision({ categoryKey: "F", categoryLabel: "应该删除" });
		expect(isDeletionDecision(decision, settings)).toBe(false);
	});
});

describe("normalizeFolder", () => {
	it("去掉首尾斜杠", () => {
		expect(normalizeFolder("/Inbox/")).toBe("Inbox");
	});

	it("反斜杠归一成正斜杠", () => {
		expect(normalizeFolder("\\Inbox\\子目录")).toBe("Inbox/子目录");
	});

	it("空值返回空串", () => {
		expect(normalizeFolder("")).toBe("");
		expect(normalizeFolder(undefined as unknown as string)).toBe("");
	});
});

describe("isInInboxPath", () => {
	it("监听整个库时任何路径都成立", () => {
		const settings = makeSettings({ watchScope: "vault" });
		expect(isInInboxPath("任意/位置/文件.md", settings)).toBe(true);
	});

	it("收件箱内的文件成立", () => {
		expect(isInInboxPath("Inbox/随手记.md", makeSettings())).toBe(true);
	});

	it("收件箱子目录里的文件成立", () => {
		expect(isInInboxPath("Inbox/网页剪藏/文章.md", makeSettings())).toBe(true);
	});

	it("前缀相同但不是收件箱的目录不成立", () => {
		expect(isInInboxPath("Inbox2/文件.md", makeSettings())).toBe(false);
		expect(isInInboxPath("Inbox归档/文件.md", makeSettings())).toBe(false);
	});

	it("库根目录的文件不成立", () => {
		expect(isInInboxPath("文件.md", makeSettings())).toBe(false);
	});

	it("多个收件箱文件夹都成立", () => {
		const settings = makeSettings({ inboxFolders: ["Inbox", "临时"] });
		expect(isInInboxPath("临时/a.md", settings)).toBe(true);
		expect(isInInboxPath("Inbox/a.md", settings)).toBe(true);
	});

	it("收件箱配置里出现空串时不会把整个库当成收件箱", () => {
		const settings = makeSettings({ inboxFolders: [""] });
		expect(isInInboxPath("文件.md", settings)).toBe(false);
	});

	it("带首尾斜杠或反斜杠的配置也能匹配", () => {
		const settings = makeSettings({ inboxFolders: ["/Inbox/"] });
		expect(isInInboxPath("Inbox/a.md", settings)).toBe(true);
	});
});

describe("isTooShort", () => {
	const min = 12;

	it("空白内容算太短", () => {
		expect(isTooShort("   \n\n  ", min)).toBe(true);
	});

	it("只有 frontmatter 算太短", () => {
		expect(isTooShort("---\ntitle: 标题\n---\n", min)).toBe(true);
	});

	it("只有判断块算太短", () => {
		const onlyBlock = "<!-- jev-route:start -->\n> [!jev-route] x\n<!-- jev-route:end -->";
		expect(isTooShort(onlyBlock, min)).toBe(true);
	});

	it("标记符号不计入字数", () => {
		expect(isTooShort("### --- ** *** ``` ---", min)).toBe(true);
	});

	it("实字够多时不算太短", () => {
		expect(isTooShort("明天上午十点跟张总过一下三季度路线图", min)).toBe(false);
	});

	it("minChars 为 0 时永远不算太短", () => {
		expect(isTooShort("", 0)).toBe(false);
	});
});

describe("statusViewForRoute", () => {
	it("移动成功时显示分类短名、置信度与去向", () => {
		const view = statusViewForRoute({
			decision: makeDecision(),
			settings: makeSettings(),
			moved: true,
		});
		expect(view.kind).toBe("ok");
		expect(view.text).toBe(
			t("statusMoved", { short: shortOf("D"), pct: "48%", folder: "要做的事" })
		);
		expect(view.color).toBe("#FFC53D");
	});

	it("目标是库根目录时文案写清楚", () => {
		const view = statusViewForRoute({
			decision: makeDecision({ targetFolder: "" }),
			settings: makeSettings(),
			moved: true,
		});
		expect(view.text).toBe(
			t("statusMoved", { short: shortOf("D"), pct: "48%", folder: t("vaultRoot") })
		);
	});

	it("被门槛拦下时提示存疑", () => {
		const view = statusViewForRoute({
			decision: makeDecision(),
			settings: makeSettings(),
			moved: false,
			blockedReason: "置信度不够",
		});
		expect(view.kind).toBe("warn");
		expect(view.text).toBe(t("statusUncertain", { short: shortOf("D"), pct: "48%" }));
	});

	it("本来就在目标位置时另给一句", () => {
		const view = statusViewForRoute({
			decision: makeDecision(),
			settings: makeSettings(),
			moved: false,
		});
		expect(view.kind).toBe("warn");
		expect(view.text).toBe(t("statusAtTarget", { short: shortOf("D") }));
	});

	it("分类已从设置里删掉时退回分类全名，不显示 undefined", () => {
		const settings = makeSettings();
		settings.categories = settings.categories.filter((c) => c.key !== "D");
		const view = statusViewForRoute({
			decision: makeDecision(),
			settings,
			moved: true,
		});
		expect(view.text).toBe(
			t("statusMoved", {
				short: makeDecision().categoryLabel,
				pct: "48%",
				folder: "要做的事",
			})
		);
		expect(view.color).toBe("#7F8C99");
	});
});

describe("statusViewForSuggestion", () => {
	it("过双门槛时给 ok 建议，指向目标文件夹", () => {
		const view = statusViewForSuggestion({
			decision: makeDecision(),
			settings: makeSettings(),
		});
		expect(view.kind).toBe("ok");
		expect(view.text).toBe(
			t("suggestOk", { short: shortOf("D"), pct: "48%", target: "要做的事" })
		);
		expect(view.color).toBe("#FFC53D");
	});

	it("未过门槛也给建议，但标记存疑（门槛只拦自动移动，不拦建议）", () => {
		const view = statusViewForSuggestion({
			decision: makeDecision({ confidence: 0.3 }),
			settings: makeSettings(),
		});
		expect(view.kind).toBe("warn");
		expect(view.text).toBe(
			t("suggestUncertain", { short: shortOf("D"), pct: "30%", target: "要做的事" })
		);
	});

	it("目标是库根目录时文案写清楚", () => {
		const view = statusViewForSuggestion({
			decision: makeDecision({ targetFolder: "" }),
			settings: makeSettings(),
		});
		expect(view.text).toBe(
			t("suggestOk", { short: shortOf("D"), pct: "48%", target: t("vaultRoot") })
		);
	});

	it("已经在目标文件夹里时提示无需移动", () => {
		const view = statusViewForSuggestion({
			decision: makeDecision(),
			settings: makeSettings(),
			currentPath: "要做的事/明天的安排.md",
		});
		expect(view.kind).toBe("ok");
		expect(view.text).toBe(t("suggestAtTarget", { folder: "要做的事" }));
	});

	it("目标为库根目录且文件就在库根时同样提示", () => {
		const view = statusViewForSuggestion({
			decision: makeDecision({ targetFolder: "" }),
			settings: makeSettings(),
			currentPath: "根上的笔记.md",
		});
		expect(view.text).toBe(t("suggestAtTarget", { folder: t("vaultRoot") }));
	});

	it("文件在别的文件夹时不算已在目标位置", () => {
		const view = statusViewForSuggestion({
			decision: makeDecision(),
			settings: makeSettings(),
			currentPath: "Inbox/明天的安排.md",
		});
		expect(view.text).toBe(
			t("suggestOk", { short: shortOf("D"), pct: "48%", target: "要做的事" })
		);
	});

	it("分类已从设置里删掉时退回分类全名与中性色", () => {
		const settings = makeSettings();
		settings.categories = settings.categories.filter((c) => c.key !== "D");
		const view = statusViewForSuggestion({
			decision: makeDecision(),
			settings,
		});
		expect(view.text).toBe(
			t("suggestOk", {
				short: makeDecision().categoryLabel,
				pct: "48%",
				target: "要做的事",
			})
		);
		expect(view.color).toBe("#7F8C99");
	});
});
