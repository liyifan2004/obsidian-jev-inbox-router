import {
	ConfirmationModal,
	Menu,
	Notice,
	Platform,
	Plugin,
	TFile,
	normalizePath,
	setIcon,
} from "obsidian";
import { DEFAULT_SETTINGS } from "./constants";
import { t } from "./i18n";
import { hashContent, JevClient, JevError } from "./jev-client";
import {
	CategoryPickerModal,
	FolderPickerModal,
	JevDecisionModal,
	NotePickerModal,
	addButtonIcon,
	buildFragment,
	confirmAction,
	showActionNotice,
	showHintedNotice,
} from "./modals";
import { buildRouteBlock, upsertRouteBlock } from "./note-writer";
import {
	InboxRouter,
	type MoveConflictChoice,
	type RouteResult,
	type RouterHost,
} from "./router";
import { JevSettingTab } from "./settings-tab";
import { normalizeSettings } from "./settings-normalize";
import {
	normalizeFolder,
	resolveDeletionKey,
	statusViewForRoute,
	statusViewForSuggestion,
} from "./rules";
import type { CacheEntry, JevSettings, RouterDecision, UndoEntry } from "./types";

interface PersistedData {
	settings: Partial<JevSettings>;
	cache?: Record<string, CacheEntry>;
	undo?: UndoEntry[];
}

const MAX_CACHE_ENTRIES = 300;
const MAX_UNDO_ENTRIES = 10;
const MAX_UNDO_CONTENT = 20_000;

type StatusKind = "ready" | "busy" | "ok" | "warn" | "error";

/** Obsidian 未写进公开 d.ts 的内部入口：只做特性探测后调用。 */
interface AppInternals {
	setting?: { open?: () => void; openTabById?: (id: string) => void };
	commands?: { listCommands?: () => void };
}

export default class JevInboxRouterPlugin extends Plugin implements RouterHost {
	settings: JevSettings = DEFAULT_SETTINGS;
	router!: InboxRouter;

	private client!: JevClient;
	private statusEl: HTMLElement | null = null;
	private statusTimer: number | null = null;
	/** 独立的撤销状态栏项：只在「刚刚成功移动过文件」后的窗口内存在 */
	private undoStatusEl: HTMLElement | null = null;
	private undoStatusTimer: number | null = null;
	/** 移动端的撤销入口：状态栏不可用，降级为带按钮的 Notice */
	private mobileUndoNotice: Notice | null = null;
	/** 独立的「接受」状态栏项：只在「刚给出建议且未处理」的窗口内存在 */
	private acceptStatusEl: HTMLElement | null = null;
	private acceptStatusTimer: number | null = null;
	/** 移动端的接受入口：状态栏不可用，降级为带按钮的 Notice */
	private mobileAcceptNotice: Notice | null = null;
	/** 最近一条未处理建议：状态栏「接受」与 accept-last-suggestion 命令都用它 */
	private lastSuggestion: { decision: RouterDecision; file: TFile } | null = null;
	private cacheMap = new Map<string, CacheEntry>();
	private undoStack: UndoEntry[] = [];
	private timers = new Map<string, number>();
	private busy = new Set<string>();
	private suppressUntil = 0;
	private lastResult: { result: RouteResult; file: TFile | null } | null = null;
	/** 「删除类未配置」提示每个会话只说一次 */
	private deletionWarningShown = false;
	/** 状态栏当前点击后做什么：查看判断详情，还是去设置页（缺 Key 时） */
	private statusAction: "decision" | "settings" = "decision";
	/** 撤销栈清空的原因是否为「刚刚撤销完」（而不是从没分流过） */
	private undoExhausted = false;

	// ------------------------------------------------------------- 生命周期

	async onload(): Promise<void> {
		await this.loadSettings();

		this.client = new JevClient(() => ({
			apiKey: this.settings.apiKey,
			apiUrl: this.settings.apiUrl,
			model: this.settings.model,
		}));
		this.router = new InboxRouter(this.app, this);

		this.addSettingTab(new JevSettingTab(this.app, this));
		this.setupStatusBar();
		this.registerCommands();
		this.registerMenus();
		this.registerVaultEvents();

		this.addRibbonIcon("inbox", t("ribbonScan"), () => void this.scanInbox());
	}

	onunload(): void {
		for (const timer of this.timers.values()) window.clearTimeout(timer);
		this.timers.clear();
		if (this.statusTimer !== null) window.clearTimeout(this.statusTimer);
		this.statusTimer = null;
		if (this.undoStatusTimer !== null) window.clearTimeout(this.undoStatusTimer);
		this.undoStatusTimer = null;
		if (this.acceptStatusTimer !== null) window.clearTimeout(this.acceptStatusTimer);
		this.acceptStatusTimer = null;
		if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
		this.saveTimer = null;
		// 防抖窗口内的缓存/撤销更新也要落盘，否则退出瞬间最后一次分流记录会丢
		void this.persist();
		// 显式移除状态栏节点，不依赖 Obsidian 自动回收
		this.statusEl?.detach();
		this.statusEl = null;
		this.undoStatusEl?.detach();
		this.undoStatusEl = null;
		this.acceptStatusEl?.detach();
		this.acceptStatusEl = null;
	}

	// ------------------------------------------------------- RouterHost 实现

	getSettings(): JevSettings {
		return this.settings;
	}

	getClient(): JevClient {
		return this.client;
	}

	getCache(path: string): CacheEntry | null {
		return this.cacheMap.get(path) ?? null;
	}

	setCache(path: string, entry: CacheEntry): void {
		this.cacheMap.set(path, entry);
		if (this.cacheMap.size > MAX_CACHE_ENTRIES) {
			const oldest = [...this.cacheMap.entries()].sort((a, b) => a[1].at - b[1].at);
			for (const [key] of oldest.slice(0, this.cacheMap.size - MAX_CACHE_ENTRIES)) {
				this.cacheMap.delete(key);
			}
		}
		this.scheduleSave();
	}

	invalidateCache(path: string): void {
		if (this.cacheMap.delete(path)) this.scheduleSave();
	}

	pushUndo(entry: UndoEntry): void {
		this.undoStack.push({
			...entry,
			previousContent:
				entry.previousContent && entry.previousContent.length > MAX_UNDO_CONTENT
					? null
					: entry.previousContent,
		});
		if (this.undoStack.length > MAX_UNDO_ENTRIES) {
			this.undoStack.splice(0, this.undoStack.length - MAX_UNDO_ENTRIES);
		}
		this.scheduleSave();
	}

	/** RouterHost：分流期间自己写文件，开一段静默窗口，避免自动分流自己触发自己 */
	beginSelfWrite(): void {
		this.suppressUntil = Date.now() + 5000;
	}

	/** RouterHost：目标位置同名冲突时询问用户（覆盖 / 改名 / 取消） */
	resolveMoveConflict(file: TFile, conflictPath: string): Promise<MoveConflictChoice> {
		return new Promise((resolve) => {
			let settled = false;
			const finish = (choice: MoveConflictChoice): void => {
				if (settled) return;
				settled = true;
				resolve(choice);
			};
			const parts = conflictPath.split("/");
			const name = parts.pop() ?? conflictPath;
			const folder = parts.join("/");
			const folderLabel = folder || t("vaultRoot");
			const renamed = this.nextRenamedName(file, folder);
			const body = buildFragment(
				`${t("conflictMoveLine", { note: file.path, folder: folderLabel })}\n${t("conflictExistsLine", { name })}`,
				(frag) => {
					frag.createEl("p", {
						text: t("conflictMoveLine", { note: file.path, folder: folderLabel }),
					});
					frag.createEl("p", { text: t("conflictExistsLine", { name }) });
					frag.createEl("p", {
						text: t("conflictRenameLine", { renamed }),
					});
					frag.createEl("p", {
						text: t("conflictOverwriteLine", { name }),
					});
				}
			);
			new ConfirmationModal(this.app)
				.addClass("jev-modal")
				.setTitle(t("conflictTitle"))
				.setContent(body)
				// 取消在左；破坏性动作放最右
				.addCancelButton(t("conflictCancel"))
				.addButton((btn) =>
					btn
						.setButtonText(t("conflictRename"))
						.setCta()
						.setInitialFocus()
						.onClick(() => {
							finish("rename");
						})
				)
				.addButton((btn) => {
					const handler = btn
						.setButtonText(t("conflictOverwrite"))
						.setDestructive()
						.onClick(() => {
							finish("overwrite");
						});
					addButtonIcon(btn, "trash-2");
					return handler;
				})
				.setCloseCallback(() => {
					finish("cancel");
				})
				.open();
		});
	}

	/** 与 router.moveFile 的改名规则一致：第一个没有被占用的「原名 N」 */
	private nextRenamedName(file: TFile, folder: string): string {
		const build = (suffix: string): string => {
			const candidate = `${file.basename}${suffix}.${file.extension}`;
			return normalizePath(folder ? `${folder}/${candidate}` : candidate);
		};
		for (let i = 1; i <= 100; i++) {
			const candidate = build(` ${i}`);
			if (!this.app.vault.getAbstractFileByPath(candidate)) {
				return candidate.split("/").pop() ?? candidate;
			}
		}
		return build(" 1").split("/").pop() ?? file.name;
	}

	/** RouterHost：「删除类」分类未配置或已停用时显式提醒（不静默放行、不静默拦截） */
	notifyDeletionCategoryMissing(): void {
		if (this.deletionWarningShown) return;
		this.deletionWarningShown = true;
		new Notice(t("noticeDeletionCategoryMissing"), 12000);
	}

	cacheSize(): number {
		return this.cacheMap.size;
	}

	clearCache(): void {
		this.cacheMap.clear();
		void this.saveSettings(this.settings);
	}

	/** 清空缓存前留一份快照：低危动作不弹确认框，而是在提示里给「撤销」。 */
	cacheSnapshot(): Record<string, CacheEntry> {
		const snapshot: Record<string, CacheEntry> = {};
		for (const [key, value] of this.cacheMap) snapshot[key] = value;
		return snapshot;
	}

	restoreCache(entries: Record<string, CacheEntry>): void {
		this.cacheMap = new Map(Object.entries(entries));
		void this.saveSettings(this.settings);
	}

	// ------------------------------------------------------------- 设置持久化

	async loadSettings(): Promise<void> {
		const raw = (await this.loadData()) as PersistedData | null;
		this.settings = normalizeSettings(raw?.settings ?? {});
		this.cacheMap = new Map(Object.entries(raw?.cache ?? {}));
		this.undoStack = Array.isArray(raw?.undo) ? raw.undo : [];
	}

	async saveSettings(settings: JevSettings): Promise<void> {
		this.settings = settings;
		await this.persist();
	}

	private saveTimer: number | null = null;

	private scheduleSave(): void {
		if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			void this.persist();
		}, 800);
	}

	private async persist(): Promise<void> {
		const cache: Record<string, CacheEntry> = {};
		for (const [key, value] of this.cacheMap) cache[key] = value;
		const data: PersistedData = {
			settings: this.settings,
			cache,
			undo: this.undoStack,
		};
		await this.saveData(data);
	}

	// ---------------------------------------------------------------- 状态栏

	/**
	 * 移动端降级开关：官方明确 addStatusBarItem 在移动端不可用（obsidian.d.ts:
	 * "Not available on mobile."），此时「接受/撤销」入口降级为带按钮的通知。
	 */
	private get useMobileFallback(): boolean {
		// 移动端降级入口与「状态栏」开关无关：关掉状态栏不能让移动端两个入口一起消失
		return Platform.isMobileApp;
	}

	private setupStatusBar(): void {
		if (this.settings.statusBarEnabled && !Platform.isMobileApp) {
			if (!this.statusEl) {
				this.statusEl = this.addStatusBarItem();
				this.statusEl.addClass("jev-status");
				// 状态栏主项是真控件：可聚焦、Enter/Space 可激活
				this.statusEl.setAttribute("role", "button");
				this.statusEl.setAttribute("tabindex", "0");
				this.statusEl.addEventListener("click", () => this.activateStatus());
				this.statusEl.addEventListener("keydown", (event) => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						this.activateStatus();
					}
				});
			}
			this.setStatus("ready", t("statusReady"));
		} else {
			if (this.statusEl) {
				this.statusEl.detach();
				this.statusEl = null;
			}
			if (!this.useMobileFallback) {
				this.hideUndoStatus();
				this.hideAcceptStatus();
				this.lastSuggestion = null;
			}
		}
	}

	refreshStatusBar(): void {
		this.setupStatusBar();
	}

	/** 就绪态的可见文字：自动分流开启时固定带后缀，直到关闭为止。 */
	private idleStatusText(): string {
		return this.settings.autoRouteEnabled ? t("statusIdleAutoRoute") : "JEV";
	}

	/** 状态栏点击 / 键盘激活：与当前可见文字对应的动作保持一致。 */
	private activateStatus(): void {
		if (this.statusAction === "settings") {
			this.openPluginSettings();
			return;
		}
		this.showLastDecision();
	}

	/** 打开本插件的设置页（通过 Obsidian 内部入口，做特性探测，失败时静默降级）。 */
	private openPluginSettings(): void {
		const internals = this.app as unknown as AppInternals;
		try {
			internals.setting?.open?.();
			const id = this.manifest?.id;
			if (id) internals.setting?.openTabById?.(id);
		} catch {
			// 内部入口不可用时不影响其它流程
		}
	}

	/** 打开命令面板。 */
	private openCommandPalette(): void {
		const internals = this.app as unknown as AppInternals;
		try {
			internals.commands?.listCommands?.();
		} catch {
			// 内部入口不可用时不影响其它流程
		}
	}

	private setStatus(
		kind: StatusKind,
		text: string,
		color?: string,
		options: { sticky?: boolean; action?: "decision" | "settings" } = {}
	): void {
		if (this.statusTimer !== null) {
			window.clearTimeout(this.statusTimer);
			this.statusTimer = null;
		}
		const el = this.statusEl;
		if (!el) return;

		const visible = kind === "ready" ? this.idleStatusText() : text;
		this.statusAction = options.action ?? "decision";

		el.removeClass("is-idle", "is-busy", "is-ok", "is-warn", "is-error", "is-autoroute");
		el.addClass(`is-${kind}`);
		if (kind === "ready") el.addClass("is-idle");
		if (kind === "ready" && this.settings.autoRouteEnabled) el.addClass("is-autoroute");
		el.empty();

		// 可访问名与可见文字、点击行为同源（M14）
		const actionText =
			this.statusAction === "settings" ? t("ariaOpenSettings") : t("ariaShowDecision");
		el.setAttribute("aria-label", `${visible} · ${actionText}`);

		const dot = el.createSpan({ cls: "jev-dot jev-ink" });
		// 分类色只写进 --jev-cat，由 CSS 按主题折算；未提供时用 :root 的中性默认值
		if (color) dot.style.setProperty("--jev-cat", color);
		el.createSpan({ cls: "jev-status-text", text: visible });
		el.createSpan({ cls: "jev-hint", text: t("statusHint") });
		const hintIcon = el.createSpan({ cls: "jev-hint-icon" });
		setIcon(hintIcon, "chevron-up");

		// 缺 Key 这类持续状态不参与自动复位；一次性结果才复位
		if (
			!options.sticky &&
			(kind === "ok" || kind === "warn" || kind === "error") &&
			this.settings.statusBarClearMs > 0
		) {
			this.statusTimer = window.setTimeout(
				() => this.setStatus("ready", t("statusReady")),
				this.settings.statusBarClearMs
			);
		}
	}

	/** 成功移动后在 statusBarClearMs 窗口内提供独立的「撤销」入口 */
	private showUndoStatus(folder = ""): void {
		// 移动端没有状态栏：降级为带「撤销」按钮的通知（不受状态栏开关影响）
		if (this.useMobileFallback) {
			this.showMobileActionNotice({
				kind: "undo",
				message: t("noticeMobileUndoText", { folder: folder || t("vaultRoot") }),
				label: t("noticeMobileUndoLabel"),
				onAction: () => void this.undoLast(),
			});
			return;
		}

		if (!this.settings.statusBarEnabled) return;

		if (!this.undoStatusEl) {
			const el = this.addStatusBarItem();
			el.addClass("jev-status", "jev-undo");
			el.setAttribute("role", "button");
			el.setAttribute("tabindex", "0");
			el.setAttribute("aria-label", t("ariaUndo"));
			el.setText(t("undoLabel"));
			const activate = () => void this.undoLast();
			el.addEventListener("click", activate);
			el.addEventListener("keydown", (event) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					activate();
				}
			});
			this.undoStatusEl = el;
		}

		if (this.undoStatusTimer !== null) window.clearTimeout(this.undoStatusTimer);
		const windowMs = this.settings.statusBarClearMs > 0 ? this.settings.statusBarClearMs : 12000;
		this.undoStatusTimer = window.setTimeout(() => this.hideUndoStatus(), windowMs);
	}

	private hideUndoStatus(): void {
		if (this.undoStatusTimer !== null) {
			window.clearTimeout(this.undoStatusTimer);
			this.undoStatusTimer = null;
		}
		if (this.undoStatusEl) {
			this.undoStatusEl.detach();
			this.undoStatusEl = null;
		}
		if (this.mobileUndoNotice) {
			this.mobileUndoNotice.hide();
			this.mobileUndoNotice = null;
		}
	}

	/**
	 * 建议模式下：在 statusBarClearMs 窗口内提供独立的「接受」入口。
	 * 与撤销项同一套模式：创建/显示/detach/置 null，不允许节点残留。
	 */
	private showAcceptStatus(ariaLabel: string, folder = "", name = ""): void {
		// 移动端没有状态栏：降级为带「接受」按钮的通知（不受状态栏开关影响）
		if (this.useMobileFallback) {
			this.showMobileActionNotice({
				kind: "accept",
				message: t("noticeMobileAcceptText", {
					name: name || t("vaultRoot"),
					folder: folder || t("vaultRoot"),
				}),
				label: t("noticeMobileAcceptLabel"),
				onAction: () => void this.acceptSuggestion(),
			});
			return;
		}

		if (!this.settings.statusBarEnabled) return;

		if (!this.acceptStatusEl) {
			const el = this.addStatusBarItem();
			el.addClass("jev-status", "jev-accept");
			el.setAttribute("role", "button");
			el.setAttribute("tabindex", "0");
			el.setText(t("acceptLabel"));
			const activate = () => void this.acceptSuggestion();
			el.addEventListener("click", activate);
			el.addEventListener("keydown", (event) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					activate();
				}
			});
			this.acceptStatusEl = el;
		}
		this.acceptStatusEl.setAttribute("aria-label", ariaLabel);

		if (this.acceptStatusTimer !== null) window.clearTimeout(this.acceptStatusTimer);
		const windowMs = this.settings.statusBarClearMs > 0 ? this.settings.statusBarClearMs : 12000;
		this.acceptStatusTimer = window.setTimeout(() => this.hideAcceptStatus(), windowMs);
	}

	private hideAcceptStatus(): void {
		if (this.acceptStatusTimer !== null) {
			window.clearTimeout(this.acceptStatusTimer);
			this.acceptStatusTimer = null;
		}
		if (this.acceptStatusEl) {
			this.acceptStatusEl.detach();
			this.acceptStatusEl = null;
		}
		if (this.mobileAcceptNotice) {
			this.mobileAcceptNotice.hide();
			this.mobileAcceptNotice = null;
		}
	}

	/**
	 * 移动端降级入口：一个带按钮的常驻通知。
	 *
	 * 只用标准 DOM + `new Notice(DocumentFragment)`，
	 * 经由 `activeDocument ?? document` 创建元素，兼容弹窗窗口。
	 */
	private showMobileActionNotice(options: {
		kind: "undo" | "accept";
		message: string;
		label: string;
		onAction: () => void;
	}): void {
		// 只保留一个：新的覆盖旧的
		this.hideUndoStatus();
		this.hideAcceptStatus();

		const doc = activeDocument ?? document;
		const fragment = doc.createDocumentFragment();
		const text = doc.createElement("span");
		text.textContent = options.message;
		const button = doc.createElement("button");
		button.className = "mod-cta";
		button.textContent = options.label;
		button.addEventListener("click", () => {
			options.onAction();
		});
		fragment.appendChild(text);
		fragment.appendChild(button);

		const windowMs = this.settings.statusBarClearMs > 0 ? this.settings.statusBarClearMs : 12000;
		const notice = new Notice(fragment, windowMs);
		if (options.kind === "undo") {
			this.mobileUndoNotice = notice;
		} else {
			this.mobileAcceptNotice = notice;
		}
	}

	/** 一键接受建议：用户亲手点的接受等同人工确认，直接移动（复用 moveFileTo 的已移动状态 + 撤销项） */
	private async acceptSuggestion(): Promise<void> {
		const suggestion = this.lastSuggestion;
		if (!suggestion) return;
		this.lastSuggestion = null;
		this.hideAcceptStatus();

		const file = this.app.vault.getAbstractFileByPath(suggestion.file.path);
		if (!(file instanceof TFile)) {
			new Notice(t("noticeNoteMissing"), 6000);
			return;
		}
		// moveFileTo 会按实际移动结果回写判断块（moved: true）
		await this.moveFileTo(file, suggestion.decision.targetFolder, false, suggestion.decision);
	}

	/** 当前文件是否已在目标文件夹里（无需移动） */
	private isAlreadyAtTarget(currentPath: string, targetFolder: string): boolean {
		const at = normalizeFolder(currentPath);
		const goal = normalizeFolder(targetFolder);
		if (goal === "") return !at.includes("/");
		return at === goal || at.startsWith(`${goal}/`);
	}

	// ---------------------------------------------------------------- 命令

	private registerCommands(): void {
		// 只读 / 建议类排前面；会立刻动文件的命令靠后
		this.addCommand({
			id: "route-current-note",
			name: t("cmdRouteSuggest"),
			checkCallback: (checking) => {
				const file = this.activeMarkdownFile();
				if (!file) return false;
				if (!checking) void this.runRoute(file, { force: true, suggest: true });
				return true;
			},
		});

		this.addCommand({
			id: "analyze-current-note",
			name: t("cmdJudgeOnly"),
			checkCallback: (checking) => {
				const file = this.activeMarkdownFile();
				if (!file) return false;
				if (!checking) void this.runRoute(file, { dryRun: true, force: true });
				return true;
			},
		});

		this.addCommand({
			id: "route-current-note-move",
			name: t("cmdRouteMove"),
			checkCallback: (checking) => {
				const file = this.activeMarkdownFile();
				if (!file) return false;
				if (!checking) void this.runRoute(file, { force: true, suggest: false });
				return true;
			},
		});

		this.addCommand({
			id: "scan-inbox",
			name: t("cmdScanInbox"),
			callback: () => void this.scanInbox(),
		});

		this.addCommand({
			id: "show-last-decision",
			name: t("cmdShowDecision"),
			callback: () => this.showLastDecision(),
		});

		// 不依赖当前活动笔记的兜底入口：没有活动笔记时挑一篇再判断
		this.addCommand({
			id: "pick-note-and-judge",
			name: t("cmdPickNote"),
			callback: () => {
				const active = this.activeMarkdownFile();
				if (active) {
					void this.runRoute(active, { force: true, suggest: true });
					return;
				}
				new NotePickerModal(
					this.app,
					this.app.vault.getMarkdownFiles(),
					(file) => void this.runRoute(file, { force: true, suggest: true })
				).open();
			},
		});

		this.addCommand({
			id: "enable-auto-route",
			name: t("cmdEnableAutoRoute"),
			checkCallback: (checking) => {
				if (this.settings.autoRouteEnabled) return false;
				if (!checking) void this.setAutoRoute(true);
				return true;
			},
		});

		this.addCommand({
			id: "disable-auto-route",
			name: t("cmdDisableAutoRoute"),
			checkCallback: (checking) => {
				if (!this.settings.autoRouteEnabled) return false;
				if (!checking) void this.setAutoRoute(false);
				return true;
			},
		});

		this.addCommand({
			id: "accept-last-suggestion",
			name: t("cmdAcceptLast"),
			checkCallback: (checking) => {
				if (!this.lastSuggestion) return false;
				if (!checking) void this.acceptSuggestion();
				return true;
			},
		});

		this.addCommand({
			id: "undo-last-route",
			name: t("cmdUndoLast"),
			callback: () => void this.undoLast(),
		});
	}

	/** 自动分流开关：持久状态栏指示 + 带后果与关闭出口的通知。 */
	private async setAutoRoute(enabled: boolean): Promise<void> {
		this.settings.autoRouteEnabled = enabled;
		await this.persist();
		this.setStatus("ready", t("statusReady"));
		if (enabled) {
			const folders =
				this.settings.watchScope === "vault"
					? t("optionWatchVault")
					: this.settings.indexFolder || t("vaultRoot");
			showActionNotice(
				t("noticeAutoRouteOn", { folders }),
				t("noticeAutoRouteOnAction"),
				() => void this.setAutoRoute(false),
				8000
			);
		} else {
			new Notice(t("noticeAutoRouteOff"));
		}
	}

	private registerMenus(): void {
		const addItems = (menu: Menu, file: TFile) => {
			menu.addItem((item) =>
				item
					.setTitle(t("menuSuggest"))
					.setIcon("inbox")
					.onClick(() => void this.runRoute(file, { force: true, suggest: true }))
			);
			menu.addItem((item) =>
				item
					.setTitle(t("menuJudgeOnly"))
					.setIcon("search")
					.onClick(() => void this.runRoute(file, { dryRun: true, force: true }))
			);
			menu.addItem((item) =>
				item
					.setTitle(t("menuMoveTo"))
					.setIcon("folder-input")
					.onClick(() => {
						new FolderPickerModal(this.app, this.router.getAllFolders(), (folder) => {
							void this.moveFileTo(file, folder);
						}).open();
					})
			);
		};

		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (file instanceof TFile && file.extension === "md") addItems(menu, file);
			})
		);

		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu) => {
				const file = this.activeMarkdownFile();
				if (file) addItems(menu, file);
			})
		);
	}

	private registerVaultEvents(): void {
		const onChange = (file: unknown) => {
			if (!(file instanceof TFile)) return;
			if (file.extension !== "md") return;
			this.scheduleAutoRoute(file);
		};

		this.registerEvent(this.app.vault.on("create", onChange));
		this.registerEvent(this.app.vault.on("modify", onChange));
	}

	private activeMarkdownFile(): TFile | null {
		const file = this.app.workspace.getActiveFile();
		if (file && file.extension === "md") return file;
		return null;
	}

	// ------------------------------------------------------------ 自动分流

	private scheduleAutoRoute(file: TFile): void {
		if (!this.settings.autoRouteEnabled) return;
		if (Date.now() < this.suppressUntil) return;
		if (!this.router.isInInbox(file, this.settings)) return;
		if (this.busy.has(file.path)) return;

		const existing = this.timers.get(file.path);
		if (existing !== undefined) window.clearTimeout(existing);

		const timer = window.setTimeout(() => {
			this.timers.delete(file.path);
			const current = this.app.vault.getAbstractFileByPath(file.path);
			if (!(current instanceof TFile)) return;
			// 开了「自动分流前确认」时，这里只判断并弹窗，是否移动交给用户在弹窗里决定。
			void this.runRoute(current, {
				quiet: true,
				dryRun: this.settings.autoRouteRequireConfirm,
			});
		}, this.settings.autoRouteDelayMs);

		this.timers.set(file.path, timer);
	}

	// ------------------------------------------------------------ 主流程

	private async runRoute(
		file: TFile,
		options: {
			dryRun?: boolean;
			force?: boolean;
			/** 自动触发时更安静：不弹通知，只更新状态栏与弹窗 */
			quiet?: boolean;
			/**
			 * 建议/移动模式的显式指定：
			 * true  = 判断后不动文件，状态栏给建议 + 一键接受；
			 * false = 判断达标后直接移动（v0.1 行为）；
			 * 省略  = 按设置 moveOnJudge 决定（默认建议模式）。
			 */
			suggest?: boolean;
		} = {}
	): Promise<RouteResult | null> {
		if (this.busy.has(file.path)) return null;

		if (!this.settings.apiKey.trim()) {
			// 缺 Key 是持续状态：不参与 12 秒复位，点击直接去设置页
			this.setStatus("error", t("statusMissingKey"), undefined, {
				sticky: true,
				action: "settings",
			});
			showActionNotice(t("noticeMissingKey"), t("noticeOpenSettings"), () =>
				this.openPluginSettings()
			);
			return null;
		}

		// 新判断产生时，先清掉上一次的接受项与撤销项，避免状态栏残留旧建议
		const suggestionMode =
			options.dryRun !== true && (options.suggest ?? !this.settings.moveOnJudge);
		this.lastSuggestion = null;
		this.hideAcceptStatus();
		this.hideUndoStatus();

		this.busy.add(file.path);
		this.suppressUntil = Date.now() + 5000;
		this.setStatus("busy", t("statusAnalyzing", { name: file.basename }));

		try {
			if (!options.force) {
				const raw = await this.app.vault.cachedRead(file);
				if (this.router.tooShort(raw, this.settings.minChars)) {
					this.setStatus("ready", t("statusTooShort"));
					return null;
				}
			}

			const result = await this.router.route(file, {
				dryRun: options.dryRun,
				force: options.force,
				// 建议模式：只判断不动文件（判断块 / frontmatter 照常写，结果照常进缓存）
				allowMove: suggestionMode ? false : undefined,
			});

			const after = this.app.vault.getAbstractFileByPath(result.toPath);
			this.lastResult = {
				result,
				file: after instanceof TFile ? after : file,
			};
			this.report(result, options, suggestionMode);
			return result;
		} catch (error) {
			const message = error instanceof JevError ? error.message : String(error);
			this.setStatus("error", t("statusJudgeFailed"));
			if (!options.quiet) new Notice(t("noticeJudgeFailed", { message }), 12000);
			else console.error("[jev-inbox-router]", error);
			return null;
		} finally {
			this.busy.delete(file.path);
			this.suppressUntil = Date.now() + 2500;
		}
	}

	private report(
		result: RouteResult,
		options: { dryRun?: boolean; quiet?: boolean },
		suggestionMode: boolean
	): void {
		const d = result.decision;

		if (options.dryRun) {
			const category = this.settings.categories.find((c) => c.key === d.categoryKey);
			this.setStatus(
				"ok",
				`${category?.short ?? d.categoryLabel} ${Math.round(d.confidence * 100)}%`,
				category?.color
			);
			this.showDecisionModal(result);
			return;
		}

		// 建议模式：不动文件，状态栏给建议 + 一键接受
		if (suggestionMode && !result.moved) {
			this.reportSuggestion(result);
			return;
		}

		const view = statusViewForRoute({
			decision: d,
			settings: this.settings,
			moved: result.moved,
			blockedReason: result.blockedReason,
		});
		this.setStatus(view.kind, view.text, view.color);
		// 自动分流（quiet）也要有就地退路：先挂上撤销入口，再决定是否发通知
		if (result.moved) this.showUndoStatus(d.targetFolder);

		const renamedName = result.moved
			? (result.toPath.split("/").pop() ?? result.toPath)
			: "";
		// 改名 / 覆盖是静默改名的反面：即使自动分流也必须让用户看见
		if (result.moved && result.renamedFromConflict) {
			new Notice(
				t("noticeRoutedRenamed", {
					key: d.categoryKey,
					label: d.categoryLabel,
					pct: Math.round(d.confidence * 100),
					folder: d.targetFolder || t("vaultRoot"),
					name: renamedName,
				}),
				8000
			);
		} else if (result.moved && result.overwrittenConflict) {
			new Notice(
				t("noticeRoutedOverwritten", {
					key: d.categoryKey,
					label: d.categoryLabel,
					pct: Math.round(d.confidence * 100),
					folder: d.targetFolder || t("vaultRoot"),
				}),
				8000
			);
		}

		if (options.quiet) return;

		if (result.moved) {
			if (result.renamedFromConflict || result.overwrittenConflict) return;
			new Notice(
				t("noticeRouted", {
					key: d.categoryKey,
					label: d.categoryLabel,
					pct: Math.round(d.confidence * 100),
					folder: d.targetFolder || t("vaultRoot"),
				}),
				5000
			);
		} else if (result.blockedReason) {
			new Notice(t("noticeMarkedOnly", { reason: result.blockedReason }), 8000);
		}
	}

	/** 建议模式的结果呈现：目标 ≠ 当前位置时给建议 + 接受项；已在目标位置则只提示 */
	private reportSuggestion(result: RouteResult): void {
		const d = result.decision;
		const file = this.lastResult?.file ?? null;
		const currentPath = result.toPath || file?.path || "";

		if (this.isAlreadyAtTarget(currentPath, d.targetFolder)) {
			this.lastSuggestion = null;
			this.hideAcceptStatus();
			const view = statusViewForSuggestion({
				decision: d,
				settings: this.settings,
				currentPath,
			});
			this.setStatus(view.kind, view.text, view.color);
			return;
		}

		const view = statusViewForSuggestion({ decision: d, settings: this.settings });
		this.setStatus(view.kind, view.text, view.color);
		if (file) {
			this.lastSuggestion = { decision: d, file };
			this.showAcceptStatus(
				t("ariaAccept", { folder: d.targetFolder || t("vaultRoot") }),
				d.targetFolder,
				file.basename
			);
		}
	}

	private async moveFileTo(
		file: TFile,
		folder: string,
		quiet = false,
		forcedDecision?: RouterDecision
	): Promise<RouteResult | null> {
		this.busy.add(file.path);
		this.suppressUntil = Date.now() + 5000;
		try {
			const fromPath = file.path;
			// 手动移动会重写判断块；先留一份原文，撤销时才能把旧块还原
			let previousContent: string | null = null;
			if (this.settings.blockEnabled) {
				try {
					previousContent = await this.app.vault.read(file);
				} catch {
					previousContent = null;
				}
			}
			const outcome = await this.router.moveTo(file, folder, (conflictPath) =>
				this.resolveMoveConflict(file, conflictPath)
			);
			if (outcome.cancelled) {
				this.setStatus("ready", t("statusMoveCancelled"));
				if (!quiet) new Notice(t("noticeMoveCancelled"), 6000);
				return null;
			}
			const target = outcome.path;
			// 只有「本次移动的就是上次判断的那个文件、且目标一致」才复用判断结果；
			// 否则（右键移动别的文件、或改去别处）用手工决策，目标以实际移动为准，
			// 避免详情弹窗/撤销记录里出现与实际去向不符的旧分类。
			const last = this.lastResult;
			const reusable =
				last && last.file && last.file.path === file.path && last.result.decision.targetFolder === folder
					? last.result.decision
					: null;
			const decision: RouterDecision = forcedDecision ?? reusable ?? {
				categoryKey: t("manualKey"),
				categoryLabel: t("manualLabel"),
				targetFolder: folder,
				confidence: 1,
				modelConfidence: null,
				margin: Number.POSITIVE_INFINITY,
				ranking: [],
				valueIndex: null,
				valueLevels: [],
				model: "manual",
				at: Date.now(),
			};
			const result: RouteResult = {
				decision,
				fromPath,
				toPath: target,
				moved: outcome.moved,
				fromCache: false,
				renamedFromConflict: outcome.renamed,
				overwrittenConflict: outcome.overwritten,
			};
			const after = this.app.vault.getAbstractFileByPath(target);
			const movedFile = after instanceof TFile ? after : file;
			this.lastResult = { result, file: movedFile };
			if (result.moved) {
				this.invalidateCache(fromPath);
				// 手动纠正后重写判断块：块里的去向必须与笔记实际位置一致（B-1）
				if (this.settings.blockEnabled) {
					try {
						const block = buildRouteBlock(decision, this.settings, {
							moved: true,
							renamedTo: outcome.renamed
								? (target.split("/").pop() ?? target)
								: undefined,
						});
						this.beginSelfWrite();
						await this.app.vault.process(movedFile, (data) =>
							upsertRouteBlock(data, block, this.settings.blockPlacement)
						);
					} catch {
						// 回写失败不影响移动结果
					}
				}
				let writtenHash: string | null = null;
				if (previousContent !== null) {
					try {
						writtenHash = hashContent(await this.app.vault.read(movedFile));
					} catch {
						writtenHash = null;
					}
				}
				this.pushUndo({
					path: target,
					previousPath: fromPath,
					previousContent,
					writtenHash,
					at: Date.now(),
				});
				this.setStatus("ok", t("statusMovedTo", { folder: folder || t("vaultRoot") }));
				this.showUndoStatus(folder);
				const renamedName = target.split("/").pop() ?? target;
				if (outcome.renamed) {
					new Notice(
						t("noticeMovedToRenamed", {
							folder: folder || t("vaultRoot"),
							name: renamedName,
						}),
						8000
					);
				} else if (outcome.overwritten) {
					new Notice(
						t("noticeMovedToOverwritten", { folder: folder || t("vaultRoot") }),
						8000
					);
				} else if (!quiet) {
					new Notice(t("noticeMovedTo", { folder: folder || t("vaultRoot") }));
				}
			} else {
				this.setStatus("ready", t("statusAlreadyAtTarget"));
			}
			return result;
		} catch (error) {
			this.setStatus("error", t("statusMoveFailed"));
			new Notice(
				t("noticeMoveFailed", {
					message: error instanceof Error ? error.message : String(error),
				}),
				8000
			);
			return null;
		} finally {
			this.busy.delete(file.path);
			this.suppressUntil = Date.now() + 2500;
		}
	}

	// ------------------------------------------------------------ 批量扫描

	private async scanInbox(): Promise<void> {
		const folders =
			this.settings.watchScope === "vault"
				? [""]
				: this.settings.inboxFolders.length > 0
					? this.settings.inboxFolders
					: ["Inbox"];

		const seen = new Set<string>();
		const files: TFile[] = [];
		for (const folder of folders) {
			for (const file of this.router.listMarkdownFiles(folder)) {
				if (!seen.has(file.path)) {
					seen.add(file.path);
					files.push(file);
				}
			}
		}

		if (files.length === 0) {
			showActionNotice(
				t("noticeInboxEmpty", {
					folders: folders.map((f) => f || t("vaultRoot")).join(" / "),
					minChars: this.settings.minChars,
				}),
				t("noticeInboxEmptyAction"),
				() => this.openPluginSettings()
			);
			return;
		}

		const notice = new Notice("", 0);
		let index = 0;
		let moved = 0;
		let suggested = 0;
		let blocked = 0;
		let failed = 0;
		let skipped = 0;
		// 建议模式下批量扫描只判断不移动（runRoute 按 moveOnJudge 自动进入建议流）
		const suggestionMode = !this.settings.moveOnJudge;

		for (const file of files) {
			index++;
			notice.setMessage(t("noticeScanProgress", { index, total: files.length, path: file.path }));
			const current = this.app.vault.getAbstractFileByPath(file.path);
			if (!(current instanceof TFile)) {
				skipped++;
				continue;
			}
			const raw = await this.app.vault.cachedRead(current);
			if (this.router.tooShort(raw, this.settings.minChars)) {
				skipped++;
				continue;
			}
			const result = await this.runRoute(current, { quiet: true });
			if (!result) failed++;
			else if (result.moved) moved++;
			else if (suggestionMode) suggested++;
			else blocked++;
			await new Promise((resolve) => window.setTimeout(resolve, 150));
		}

		notice.hide();
		new Notice(
			suggestionMode
				? t("noticeScanSuggest", {
						total: index,
						suggested,
						skipped,
						failed,
					})
				: t("noticeScanMoved", {
						total: index,
						moved,
						marked: blocked,
						skipped,
						failed,
					}),
			9000
		);
		this.setStatus(
			"ok",
			suggestionMode
				? t("statusScanSuggest", { count: suggested })
				: t("statusScanMoved", { count: moved })
		);
	}

	// ---------------------------------------------------------------- 撤销

	private async undoLast(): Promise<void> {
		const entry = this.undoStack[this.undoStack.length - 1];
		if (!entry) {
			// 区分「从没分流过」与「最近几条都撤销完了」，并写明保留条数
			const exhausted = this.undoExhausted === true;
			showHintedNotice(
				exhausted
					? t("noticeNothingToUndoExhausted", { max: MAX_UNDO_ENTRIES })
					: t("noticeNothingToUndoEmpty"),
				t("noticeNothingToUndoHint", { max: MAX_UNDO_ENTRIES })
			);
			return;
		}
		this.suppressUntil = Date.now() + 4000;
		const outcome = await this.router.undo(entry);
		if (outcome.ok) {
			this.undoStack.pop();
			this.undoExhausted = true;
			new Notice(
				outcome.content === "skipped"
					? t("noticeUndoneKeptEdits", { path: entry.path, previousPath: entry.previousPath })
					: t("noticeUndone", { path: entry.path, previousPath: entry.previousPath }),
				6000
			);
			this.setStatus("ok", t("statusUndone"));
			this.hideUndoStatus();
		} else if (outcome.reason === "missing") {
			// 文件都没了，这条记录无法再撤销，丢弃并明说
			this.undoStack.pop();
			new Notice(t("noticeUndoFailed", { path: entry.path }), 8000);
			this.setStatus("error", t("statusUndoFailed"));
			this.hideUndoStatus();
		} else {
			// conflict / error：记录保留在栈里，用户处理完可以再次撤销（ISS-009）。
			// 这时重新挂出撤销入口，让用户不必去翻命令面板。
			new Notice(
				t("noticeUndoRetry", {
					path: entry.path,
					reason:
						outcome.reason === "conflict"
							? t("noticeUndoRetryConflict")
							: t("noticeUndoRetryError"),
				}),
				8000
			);
			this.setStatus("error", t("statusUndoFailed"));
			this.showUndoStatus();
		}
		void this.persist();
	}

	// ------------------------------------------------------------ 详情弹窗

	showLastDecision(): void {
		if (!this.lastResult) {
			showActionNotice(
				t("noticeNoDecisionYet"),
				t("noticeOpenCommandPalette"),
				() => this.openCommandPalette(),
				8000
			);
			return;
		}
		this.showDecisionModal(this.lastResult.result);
	}

	private showDecisionModal(result: RouteResult): void {
		const file = this.lastResult?.file ?? null;
		new JevDecisionModal(
			this.app,
			result.decision,
			this.settings,
			{
				moveToFolder: async (folder) => {
					if (!file) return;
					await this.moveFileTo(file, folder);
				},
				pickOther: () => {
					if (!file) return;
					new CategoryPickerModal(this.app, this.settings.categories, {
						currentKey: result.decision.categoryKey,
						deletionKey: resolveDeletionKey(this.settings),
						noteName: file.basename,
						notePath: file.path,
						onChoose: (key) => {
							const category = this.settings.categories.find((c) => c.key === key);
							if (category) void this.moveFileTo(file, category.folder);
						},
						onOpenSettings: () => this.openPluginSettings(),
					}).open();
				},
				reroute: async () => {
					if (!file) return;
					await this.runRoute(file, { force: true });
				},
				removeBlock: async () => {
					if (!file) return;
					const noteName = file.path;
					const body = buildFragment(
						t("removeBlockBody", { name: noteName }),
						(frag) => {
							frag.createEl("p", {
								text: t("removeBlockBody", { name: noteName }),
							});
						}
					);
					confirmAction(this.app, {
						title: t("removeBlockTitle"),
						body,
						confirmText: t("confirmRemoveBlock"),
						confirmIcon: "trash-2",
						onConfirm: async () => {
							const current = this.app.vault.getAbstractFileByPath(file.path);
							if (!(current instanceof TFile)) {
								new Notice(t("noticeNoteMissing"), 6000);
								return;
							}
							await this.router.removeBlock(current);
							new Notice(t("noticeBlockRemoved"));
						},
					});
				},
			},
			file
		).open();
	}
}
