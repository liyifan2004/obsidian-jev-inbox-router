import {
	App,
	ConfirmationModal,
	Menu,
	Modal,
	Notice,
	Setting,
	SuggestModal,
	TFile,
	setIcon,
} from "obsidian";
import { t } from "./i18n";
import { pct } from "./note-writer";
import { evaluateGate } from "./rules";
import type { CategoryConfig, JevSettings, RouterDecision } from "./types";

/** 在真实 Obsidian 里创建 DocumentFragment；测试的 node 环境没有它，退回纯文本。 */
export function buildFragment(
	fallback: string,
	build: (fragment: DocumentFragment) => void
): string | DocumentFragment {
	if (typeof createFragment !== "function") return fallback;
	return createFragment(build);
}

async function copyToClipboard(
	text: string,
	copiedKey: "decisionCriteriaCopied" | "decisionDiagnosticsCopied"
): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		new Notice(t(copiedKey), 3000);
	} catch {
		new Notice(t("copyFailed"), 5000);
	}
}

/** 带一个可点动作的 Notice（空态 / 错误态的「下一步」）。 */
export function showActionNotice(
	message: string,
	actionLabel: string,
	onAction: () => void,
	timeout = 8000
): void {
	const fragment = createFragment((frag) => {
		frag.createSpan({ cls: "jev-notice-text", text: message });
		const button = frag.createEl("button", {
			cls: "mod-cta jev-notice-btn",
			text: actionLabel,
			attr: { type: "button" },
		});
		button.addEventListener("click", () => {
			notice?.hide();
			onAction();
		});
	});
	let notice: Notice | null = null;
	notice = new Notice(fragment, timeout);
}

/** 一行结论 + 一行弱化补充说明的 Notice。 */
export function showHintedNotice(message: string, hint: string, timeout = 6000): void {
	const fragment = createFragment((frag) => {
		frag.createDiv({ cls: "jev-notice-text", text: message });
		frag.createDiv({ cls: "jev-notice-hint", text: hint });
	});
	new Notice(fragment, timeout);
}

type ConfirmIcon = "alert-triangle" | "trash-2" | "rotate-ccw" | "type" | "database" | "check";

/**
 * 给按钮加上 lucide 图标，同时保留文字。
 *
 * Obsidian 的 `ButtonComponent.setIcon()` 会清掉按钮文字；先 `setButtonText`
 * 再 `setIcon` 会得到无文字纯图标按钮。这里改为手动 prepend 一个图标 span，
 * 文字与图标同时存在（图标只是冗余线索，文字才是按钮的可见名称）。
 */
export function addButtonIcon(btn: { buttonEl?: HTMLElement | null }, icon: ConfirmIcon): void {
	const el = btn.buttonEl;
	if (!el || typeof el.prepend !== "function") return;
	const iconEl = el.createSpan({ cls: "jev-btn-icon" });
	setIcon(iconEl, icon);
	el.prepend(iconEl);
}

/**
 * 中危破坏性动作的二次确认（确认框必须写出具体后果）。
 *
 * 使用 Obsidian 1.13.0 官方 `ConfirmationModal`：原生按钮行、焦点顺序、
 * Esc / 点击遮罩关闭都由框架处理。确认按钮用 `setDestructive().setCta()`
 * 标成原生实心危险动作，并配 lucide 图标（不只靠颜色表达危险）。
 */
export function confirmAction(
	app: App,
	options: {
		title: string;
		body: string | DocumentFragment;
		confirmText: string;
		/** 可逆动作（如应用预设，带快照可还原）用 primary；不可逆删除类动作用 destructive */
		tone?: "destructive" | "primary";
		confirmIcon?: ConfirmIcon;
		onConfirm: () => void | Promise<void>;
	}
): void {
	const destructive = options.tone !== "primary";
	new ConfirmationModal(app)
		.addClass("jev-modal")
		.setTitle(options.title)
		.setContent(options.body)
		.addCancelButton(t("cancel"))
		.addButton((btn) => {
			const base = btn.setButtonText(options.confirmText);
			const styled = destructive ? base.setDestructive() : base;
			const handler = styled.setCta().onClick(async () => {
				await options.onConfirm();
			});
			addButtonIcon(
				btn,
				options.confirmIcon ?? (destructive ? "alert-triangle" : "check")
			);
			return handler;
		})
		.open();
}

/**
 * 高危（不可逆且丢用户数据）动作的确认。
 *
 * 与中危模板的区别：多一道明确勾选（`addCheckbox`），勾上之前确认按钮禁用。
 * 用于「恢复全部默认设置」：会清空 API Key 与全部手写判据。
 */
export function confirmHighRiskAction(
	app: App,
	options: {
		title: string;
		body: string | DocumentFragment;
		checkboxLabel: string;
		confirmText: string;
		onConfirm: () => void | Promise<void>;
	}
): void {
	let confirmed = false;
	let confirmButton: { setDisabled(disabled: boolean): unknown } | null = null;

	new ConfirmationModal(app)
		.addClass("jev-modal")
		.setTitle(options.title)
		.setContent(options.body)
		.addCancelButton(t("cancel"))
		.addCheckbox(options.checkboxLabel, (value: boolean) => {
			confirmed = value;
			confirmButton?.setDisabled(!value);
		})
		.addButton((btn) => {
			confirmButton = btn;
			const handler = btn
				.setButtonText(options.confirmText)
				.setDestructive()
				.setCta()
				.setDisabled(true)
				.onClick(async () => {
					if (!confirmed) return true;
					await options.onConfirm();
					return undefined;
				});
			addButtonIcon(btn, "alert-triangle");
			return handler;
		})
		.open();
}

export interface DecisionModalActions {
	moveToFolder(folder: string): Promise<void> | void;
	/** 打开分类选择器，让用户改判到别的分类 */
	pickOther(): Promise<void> | void;
	reroute(): Promise<void> | void;
	removeBlock(): Promise<void> | void;
}

function formatTime(at: number): string {
	const d = new Date(at);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
		d.getHours()
	)}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 「完整判断信息」弹窗：状态栏点一下就能看到全部细节 */
export class JevDecisionModal extends Modal {
	constructor(
		app: App,
		private readonly decision: RouterDecision,
		private readonly settings: JevSettings,
		private readonly actions: DecisionModalActions,
		private readonly file: TFile | null
	) {
		super(app);
	}

	// async + await super.onOpen()：
	// 基类 Modal.onOpen() 的签名是 `Promise<void> | void`，
	// 直接 `super.onOpen()` 会丢掉可能存在的 Promise（@typescript-eslint/no-floating-promises）。
	// await 之后语义与原来完全一致（父类只是同步建好 DOM）。
	async onOpen(): Promise<void> {
		await super.onOpen();
		const { contentEl } = this;
		contentEl.addClass("jev-modal");
		this.titleEl.setText(t("decisionTitle"));

		const d = this.decision;

		// ---- 被判断的笔记：全局入口打开时必须先回答「在说哪一篇」 ----
		const noteLine = contentEl.createDiv({ cls: "jev-note-line" });
		const noteIcon = noteLine.createSpan({ cls: "jev-note-icon" });
		setIcon(noteIcon, this.file ? "file-text" : "file-x");
		if (this.file) {
			noteLine.addClass("is-present");
			noteLine.createSpan({ cls: "jev-note-name", text: this.file.basename });
			noteLine.createSpan({ cls: "jev-note-path", text: this.file.path });
		} else {
			noteLine.addClass("is-missing");
			noteLine.createSpan({
				cls: "jev-note-missing",
				text: t("decisionNoteMissing"),
			});
		}

		const gate = evaluateGate(d, this.settings);

		// ---- 结论行 + 门槛状态标记（一枚独立的状态徽标，不混进数字里） ----
		const conclusion = contentEl.createDiv({ cls: "jev-conclusion" });
		const cat = conclusion.createDiv({ cls: "jev-conclusion-cat" });
		const dot = cat.createSpan({ cls: "jev-dot jev-ink" });
		dot.style.setProperty("--jev-cat", this.colorOf(d.categoryKey));
		cat.createSpan({ cls: "jev-cat-name", text: `${d.categoryKey} ${d.categoryLabel}` });

		const target = conclusion.createDiv({ cls: "jev-target" });
		const arrow = target.createSpan({ cls: "jev-arrow" });
		setIcon(arrow, "arrow-right");
		const targetPath = target.createSpan({
			cls: "jev-path",
			text: d.targetFolder ? d.targetFolder : t("rootParens"),
		});
		if (d.targetFolder) targetPath.setAttribute("title", d.targetFolder);

		const gateBadge = conclusion.createSpan({ cls: "jev-gate-badge" });
		gateBadge.addClass(gate.passed ? "is-passed" : "is-failed");
		const gateIcon = gateBadge.createSpan({ cls: "jev-gate-icon" });
		setIcon(gateIcon, gate.passed ? "check" : "alert-triangle");
		gateBadge.createSpan({
			text: gate.passed ? t("gatePassed") : (gate.reason ?? t("gateNotPassed")),
		});

		// ---- 判据：送进模型的说明，就是「为什么是这个去向」 ----
		const category = this.settings.categories.find((c) => c.key === d.categoryKey);
		const criteria = category
			? (category.description.trim() || category.label)
			: "";
		const criteriaBox = contentEl.createDiv({ cls: "jev-criteria" });
		const criteriaHead = criteriaBox.createDiv({ cls: "jev-criteria-head" });
		criteriaHead.createSpan({
			cls: "jev-criteria-label",
			text: t("decisionCriteriaLabel"),
		});
		const copyBtn = criteriaHead.createEl("button", {
			cls: "jev-copy-btn",
			attr: { type: "button", "aria-label": t("decisionCriteriaCopy") },
		});
		setIcon(copyBtn, "copy");
		copyBtn.createSpan({ text: t("decisionCriteriaCopy") });
		copyBtn.addEventListener("click", () => {
			void copyToClipboard(criteria, "decisionCriteriaCopied");
		});
		criteriaBox.createDiv({
			cls: "jev-criteria-text",
			text: criteria || t("decisionCriteriaEmpty"),
		});

		// ---- 键值行：只看参与决策的数字 ----
		const meta = contentEl.createEl("dl", { cls: "jev-meta-line" });
		const addKv = (label: string, value: string): void => {
			const kv = meta.createDiv({ cls: "jev-kv" });
			kv.createEl("dt", { text: label });
			kv.createEl("dd", { text: value });
		};
		addKv(
			t("kvConfidence"),
			t("confidenceValue", {
				value: pct(d.confidence),
				threshold: pct(this.settings.confidenceThreshold),
			})
		);
		addKv(
			t("kvMargin"),
			Number.isFinite(d.margin)
				? t("marginValue", {
						value: `${d.margin.toFixed(2)}×`,
						threshold: `${this.settings.marginThreshold}×`,
					})
				: t("marginFarAbove")
		);
		addKv(
			t("kvValue"),
			d.valueIndex === null
				? t("valueNotAssessed")
				: `${d.valueIndex + 1}/${d.valueLevels.length} — ${d.valueLevels[d.valueIndex]}`
		);
		contentEl.createDiv({ cls: "jev-meta-note", text: t("decisionValueNote") });

		// ---- 尾注：只留时间；模型 / token / 自报置信移入「复制诊断信息」 ----
		const foot = contentEl.createDiv({ cls: "jev-foot" });
		foot.createSpan({ text: t("decisionFootTime", { time: formatTime(d.at) }) });

		// ---- 概率分布 ----
		const chart = contentEl.createDiv({ cls: "jev-chart" });
		chart.setAttribute("role", "list");
		for (const r of d.ranking) {
			const chosen = r.key === d.categoryKey;
			const row = chart.createDiv({ cls: "jev-prob-row" });
			row.setAttribute("role", "listitem");
			if (chosen) row.addClass("is-chosen");

			// 分类字母键不再使用分类色，回归主题文字色（P0-1 根因）
			row.createDiv({ cls: "jev-prob-key", text: r.key });

			const label = row.createDiv({ cls: "jev-prob-label", text: r.label });
			label.setAttribute("title", r.label);

			const percent = Math.round(r.p * 100);
			const track = row.createDiv({ cls: "jev-prob-track" });
			const fill = track.createDiv({ cls: "jev-prob-fill" });
			if (percent <= 0) {
				row.addClass("is-zero");
			} else {
				fill.style.width = `${percent}%`;
			}
			if (chosen) {
				fill.addClass("jev-ink");
				fill.style.setProperty("--jev-cat", r.color);
			}

			row.createDiv({ cls: "jev-prob-val", text: pct(r.p) });
		}

		// ---- 操作行：一个 CTA + 换个去向 + 先不动 + ⋯（⋯ 只放无害的工具动作） ----
		const actions = contentEl.createDiv({ cls: "jev-actions" });
		const canAct = this.file !== null;
		const prominent = gate.passed && d.confidence > 0;
		const ctaText = d.targetFolder
			? t("ctaMoveTo", { folder: d.targetFolder })
			: t("ctaMoveToRoot");

		new Setting(actions)
			.addButton((b) => {
				const button = b.setButtonText(ctaText).setDisabled(!canAct);
				// 未过门槛 / 0% 概率：降级为次要按钮（仍可点，但不再抢主操作权重）
				if (prominent) button.setCta();
				return button.onClick(async () => {
					this.close();
					await this.actions.moveToFolder(d.targetFolder);
				});
			})
			.addButton((b) =>
				b
					.setButtonText(t("btnOther"))
					.setDisabled(!canAct)
					.onClick(() => {
						this.close();
						void this.actions.pickOther();
					})
			)
			.addButton((b) =>
				b.setButtonText(t("btnStay")).onClick(() => {
					this.close();
				})
			)
			.addExtraButton((b) => {
				b.setIcon("more-horizontal").setTooltip(t("moreActions"));
				b.extraSettingsEl.addClass("jev-more-btn");
				b.extraSettingsEl.setAttribute("aria-label", t("moreActions"));
				b.onClick(() => this.openMoreMenu(b.extraSettingsEl));
			});

		// ---- 中危动作独立成行：移除判断信息块不再和普通工具挤在同一个 ⋯ 里 ----
		const dangerRow = contentEl.createDiv({ cls: "jev-danger-row" });
		const removeBtn = dangerRow.createEl("button", {
			cls: "jev-text-danger-btn",
			attr: { type: "button" },
		});
		removeBtn.disabled = !canAct;
		const removeIcon = removeBtn.createSpan({ cls: "jev-btn-icon" });
		setIcon(removeIcon, "trash-2");
		removeBtn.createSpan({ text: t("menuRemoveBlock") });
		removeBtn.addEventListener("click", () => {
			this.close();
			void this.actions.removeBlock();
		});
	}

	/** 用按钮的实际位置弹出菜单，键盘激活也能正常弹出（只放无害的工具动作） */
	private openMoreMenu(anchor: HTMLElement): void {
		const menu = new Menu();
		menu.addItem((item) =>
			item
				.setTitle(t("menuReroute"))
				.setIcon("refresh-cw")
				.onClick(() => {
					this.close();
					void this.actions.reroute();
				})
		);
		menu.addItem((item) =>
			item
				.setTitle(t("decisionDiagnosticsCopy"))
				.setIcon("copy")
				.onClick(() => {
					const d = this.decision;
					const tokens = d.usage?.input_tokens ? String(d.usage.input_tokens) : "—";
					const conf = d.modelConfidence !== null ? pct(d.modelConfidence) : "—";
					const text = t("decisionDiagnostics", {
						model: d.model,
						tokens,
						conf,
						time: formatTime(d.at),
					});
					void copyToClipboard(text, "decisionDiagnosticsCopied");
				})
		);
		const rect = anchor.getBoundingClientRect();
		menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
	}

	private colorOf(key: string): string {
		return this.settings.categories.find((c) => c.key === key)?.color ?? "#888";
	}

	onClose(): void {
		super.onClose();
		this.contentEl.empty();
	}
}

export interface CategoryPickerOptions {
	currentKey: string | null;
	deletionKey: string | null;
	/** 正在被移动的笔记（全局入口打开时，必须说清在改哪一篇） */
	noteName?: string | null;
	notePath?: string | null;
	onChoose: (categoryKey: string) => void;
	onOpenSettings: () => void;
}

/** 选择另一个分类去往哪个文件夹 */
export class CategoryPickerModal extends Modal {
	constructor(
		app: App,
		private readonly categories: CategoryConfig[],
		private readonly options: CategoryPickerOptions
	) {
		super(app);
	}

	async onOpen(): Promise<void> {
		await super.onOpen();
		this.contentEl.addClass("jev-modal", "jev-picker-modal");
		this.titleEl.setText(t("pickerTitle"));

		if (this.options.noteName || this.options.notePath) {
			const noteLine = this.contentEl.createDiv({ cls: "jev-note-line is-present" });
			const noteIcon = noteLine.createSpan({ cls: "jev-note-icon" });
			setIcon(noteIcon, "file-text");
			noteLine.createSpan({
				cls: "jev-note-prefix",
				text: t("pickerMovingPrefix"),
			});
			if (this.options.noteName) {
				noteLine.createSpan({ cls: "jev-note-name", text: this.options.noteName });
			}
			if (this.options.notePath) {
				noteLine.createSpan({ cls: "jev-note-path", text: this.options.notePath });
			}
		}

		const enabled = this.categories.filter((c) => c.enabled);
		if (enabled.length === 0) {
			const empty = this.contentEl.createDiv({ cls: "jev-empty" });
			empty.createDiv({
				cls: "jev-empty-text",
				text:
					this.categories.length === 0
						? t("pickerEmptyNone")
						: t("pickerEmptyDisabled", { count: this.categories.length }),
			});
			const openBtn = empty.createEl("button", {
				cls: "mod-cta",
				text: t("pickerOpenSettings"),
				attr: { type: "button" },
			});
			openBtn.addEventListener("click", () => {
				this.close();
				this.options.onOpenSettings();
			});
			return;
		}

		let query = "";
		if (enabled.length > 8) {
			const search = this.contentEl.createEl("input", {
				cls: "text-input jev-picker-search",
				attr: {
					type: "search",
					placeholder: t("pickerSearchPlaceholder"),
					"aria-label": t("pickerSearchPlaceholder"),
				},
			});
			search.addEventListener("input", () => {
				query = search.value.trim().toLowerCase();
				renderRows();
			});
		}

		const list = this.contentEl.createDiv({ cls: "jev-picker-list" });
		let first: HTMLButtonElement | null = null;

		const renderRows = (): void => {
			list.empty();
			first = null;
			for (const c of enabled) {
				const criteria = c.description.trim();
				const haystack = `${c.key} ${c.label} ${c.folder} ${criteria}`.toLowerCase();
				if (query && !haystack.includes(query)) continue;

				const row = list.createEl("button", {
					cls: "jev-row jev-picker-row",
					attr: { type: "button" },
				});
				const main = row.createDiv({ cls: "jev-picker-main" });
				const dot = main.createSpan({ cls: "jev-dot jev-ink" });
				dot.style.setProperty("--jev-cat", c.color);
				main.createSpan({ cls: "jev-picker-title", text: `${c.key} ${c.label}` });
				if (this.options.currentKey === c.key) {
					main.createSpan({ cls: "jev-picker-orig", text: t("pickerOriginalTag") });
				}
				main.createSpan({
					cls: "jev-picker-sub",
					text: c.folder ? c.folder : t("rootParens"),
				});

				const criteriaEl = row.createDiv({
					cls: "jev-picker-criteria",
					text: criteria || t("pickerCriteriaFallback"),
				});
				if (criteria) criteriaEl.setAttribute("title", criteria);

				if (this.options.deletionKey === c.key) {
					const warning = row.createDiv({ cls: "jev-picker-warning" });
					const icon = warning.createSpan({ cls: "jev-picker-warning-icon" });
					setIcon(icon, "alert-triangle");
					warning.createSpan({ text: t("pickerDeletionNotice") });
				}

				row.addEventListener("click", () => {
					this.close();
					this.options.onChoose(c.key);
				});
				if (!first) first = row;
			}
		};

		renderRows();

		// 打开时把焦点放到第一行：等 Obsidian 把弹窗挂进 DOM 后再聚焦（延后一帧，
		// 不依赖任何硬编码延迟值），此时直接聚焦会被 Modal 自身的初始聚焦覆盖。
		const focusFirst = (): void => first?.focus?.();
		if (typeof window.requestAnimationFrame === "function") {
			window.requestAnimationFrame(focusFirst);
		} else {
			focusFirst();
		}
	}

	onClose(): void {
		super.onClose();
		this.contentEl.empty();
	}
}

/** 可搜索的文件夹选择器：使用 Obsidian 原生 SuggestModal，键盘导航 / 模糊搜索免费获得 */
export class FolderPickerModal extends SuggestModal<string> {
	constructor(
		app: App,
		private readonly folders: string[],
		private readonly onChoose: (folder: string) => void
	) {
		super(app);
	}

	async onOpen(): Promise<void> {
		// 必须调用基类：SuggestModal 在基类 onOpen() 里创建 inputEl / resultContainerEl
		// 并启动 updateSuggestions()，不调用会导致 this.inputEl 为 undefined 而报错。
		// 基类签名是 `Promise<void> | void`，所以要 await 而不是直接调用。
		await super.onOpen();
		this.setPlaceholder(t("folderPickerPlaceholder"));
		this.inputEl.addClass("text-input");
		this.inputEl.addClass("jev-search");
	}

	getSuggestions(query: string): string[] {
		const kw = query.trim().toLowerCase();
		const matches = this.folders.filter((f) => {
			if (!kw) return true;
			const text = f === "" ? t("vaultRoot") : f;
			return f.toLowerCase().includes(kw) || text.toLowerCase().includes(kw);
		});
		return matches.slice(0, 200);
	}

	renderSuggestion(folder: string, el: HTMLElement): void {
		el.addClass("jev-row");
		el.createSpan({ cls: "jev-path", text: folder === "" ? t("rootParens") : folder });
	}

	onChooseSuggestion(folder: string): void {
		this.onChoose(folder);
	}

	onClose(): void {
		super.onClose();
		this.contentEl.empty();
	}
}

/** 不依赖当前活动笔记的入口：挑一篇 Markdown 笔记再判断 */
export class NotePickerModal extends SuggestModal<TFile> {
	constructor(
		app: App,
		private readonly files: TFile[],
		private readonly onChoose: (file: TFile) => void
	) {
		super(app);
	}

	async onOpen(): Promise<void> {
		await super.onOpen();
		this.setPlaceholder(t("notePickerPlaceholder"));
		this.emptyStateText = t("notePickerEmpty");
		this.inputEl.addClass("text-input");
		this.inputEl.addClass("jev-search");
	}

	getSuggestions(query: string): TFile[] {
		const kw = query.trim().toLowerCase();
		const matches = this.files.filter(
			(f) =>
				!kw ||
				f.basename.toLowerCase().includes(kw) ||
				f.path.toLowerCase().includes(kw)
		);
		return matches.slice(0, 100);
	}

	renderSuggestion(file: TFile, el: HTMLElement): void {
		el.addClass("jev-row");
		el.createSpan({ cls: "jev-path", text: file.path });
	}

	onChooseSuggestion(file: TFile): void {
		this.onChoose(file);
	}

	onClose(): void {
		super.onClose();
		this.contentEl.empty();
	}
}
