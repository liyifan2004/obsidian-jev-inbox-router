import {
	App,
	Menu,
	Notice,
	PluginSettingTab,
	Setting,
	setIcon,
} from "obsidian";
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, JEV_ENDPOINT, MAX_CATEGORIES } from "./constants";
import { t } from "./i18n";
import { JevError } from "./jev-client";
import {
	FolderPickerModal,
	buildFragment,
	confirmAction,
	confirmHighRiskAction,
	showActionNotice,
} from "./modals";
import { ORGANIZATION_PRESETS, presetById, remapPresetKeys } from "./presets";
import { resolveDeletionKey } from "./rules";
import {
	addSettingRow,
	createSettingsBuilder,
	deepCopy,
	SECTION_KEYS,
} from "./settings-definitions";
import type { SettingsBuilder } from "./settings-definitions";
import type { SettingDefinitionItem } from "obsidian";
import type { CategoryConfig, JevSettings } from "./types";
import type { PresetDefinition } from "./presets";
import type JevInboxRouterPlugin from "./main";

interface AppInternals {
	setting?: { open?: () => void; openTabById?: (id: string) => void };
}

/** 分类判据的折叠行摘要：压平空白并截断。 */
function criteriaSnippet(text: string, max = 60): string {
	const flat = text.replace(/\s+/g, " ").trim();
	if (flat.length <= max) return flat;
	return `${flat.slice(0, max)}…`;
}

/**
 * 折叠行里的目标文件夹摘要：短路径完整显示；过长时保留末尾目录名
 * （保留区分度最高的尾部，而不是全都截成同一个前缀）。
 */
function compactFolderPath(folder: string, max = 14): string {
	const clean = folder.trim();
	if (!clean || clean.length <= max) return clean;
	const parts = clean.split("/").filter(Boolean);
	const tailTwo = parts.slice(-2).join("/");
	if (tailTwo && tailTwo.length <= max) return `…/${tailTwo}`;
	const last = parts[parts.length - 1] ?? clean;
	return `…/${last}`;
}

/** 把一个设置行置为不可用（在控件挂完之后调用，确保子控件一起禁用）。 */
function disableRow(setting: Setting): void {
	setting.settingEl.addClass("jev-row-disabled");
	setting.setDisabled(true);
}

function linkFragment(
	before: string,
	linkText: string,
	url: string,
	after: string
): string | DocumentFragment {
	return buildFragment(`${before}${linkText}${after}`, (frag) => {
		frag.createSpan({ text: before });
		frag.createEl("a", { cls: "jev-link", text: linkText, href: url });
		frag.createSpan({ text: after });
	});
}

function clickableFragment(
	before: string,
	linkText: string,
	onClick: () => void,
	after: string
): string | DocumentFragment {
	return buildFragment(`${before}${linkText}${after}`, (frag) => {
		frag.createSpan({ text: before });
		const link = frag.createEl("a", { cls: "jev-link", text: linkText });
		link.addEventListener("click", (event) => {
			event.preventDefault();
			onClick();
		});
		frag.createSpan({ text: after });
	});
}

function codeFragment(before: string, code: string, after: string): string | DocumentFragment {
	return buildFragment(`${before}${code}${after}`, (frag) => {
		frag.createSpan({ text: before });
		frag.createEl("code", { text: code });
		frag.createSpan({ text: after });
	});
}

/** 滑杆 + 可输入精确值的数字框（门槛 / 等待时间共用）。 */
function addPreciseSlider(
	setting: Setting,
	options: {
		min: number;
		max: number;
		step: number;
		value: number;
		digits: number;
		onChange: (value: number) => Promise<void> | void;
	}
): void {
	let textComp: { setValue(value: string): unknown } | null = null;
	let sliderComp: { setValue(value: number): unknown } | null = null;
	const display = (value: number): string => String(Number(value.toFixed(options.digits)));
	const clamp = (value: number): number =>
		Math.min(options.max, Math.max(options.min, Number(value.toFixed(options.digits))));

	setting.addSlider((slider) => {
		sliderComp = slider;
		slider
			.setLimits(options.min, options.max, options.step)
			.setValue(options.value)
			.onChange((value: number) => {
				const next = clamp(value);
				textComp?.setValue(display(next));
				return options.onChange(next);
			});
	});
	setting.addText((text) => {
		textComp = text;
		text.inputEl.addClass("text-input", "jev-number-input");
		text.setValue(display(options.value));
		text.onChange((value: string) => {
			const parsed = Number.parseFloat(value);
			if (!Number.isFinite(parsed)) return;
			const next = clamp(parsed);
			sliderComp?.setValue(next);
			return options.onChange(next);
		});
	});
}

export class JevSettingTab extends PluginSettingTab {
	private draft: JevSettings;
	private folders: string[] = [];
	private expanded = new Set<string>();
	/** 组织方式：展开了分类清单的预设 id */
	private expandedPresets = new Set<string>();
	/** 组织方式：当前点选的预设（只是高亮，不生效；应用由「应用」按钮统一触发） */
	private selectedPresetId: string | null = null;
	/** 组织方式：应用方式（替换 / 追加），会话内记忆 */
	private applyMode: "replace" | "append" = "replace";
	/** 组织方式：应用时是否预建预设的文件夹 */
	private applyCreateFolders = true;
	/** 「测试连接」行内最后一次结果 */
	private testStatus: { kind: "ok" | "error"; text: string } | null = null;

	constructor(app: App, private readonly plugin: JevInboxRouterPlugin) {
		super(app, plugin);
		this.draft = plugin.settings;
	}

	/**
	 * 声明式设置定义（Obsidian 1.13+，本插件最低支持版本）。
	 *
	 * Obsidian 自己渲染这些定义，并把每一项登记进**设置搜索**。
	 * 分组标题不含插件名、不用 `createEl("h2"/"h3")` 造标题——
	 * 商店审查的两条硬约束在这里落地。
	 */
	getSettingDefinitions(): SettingDefinitionItem[] {
		const sink = createSettingsBuilder();

		// 同步草稿与文件夹列表：分类卡片的「目标文件夹」选择器要拿到真实文件夹；
		// 给容器加 `jev-settings` 类，CSS 的响应式规则以这个类为前提。
		this.draft = this.plugin.settings;
		this.folders = this.plugin.router.getAllFolders();
		this.containerEl.addClass("jev-settings");

		// 开场说明：说明 JEV 只做分类与投递、不改写内容；并给出当前还差什么。
		sink.topBlock(
			"settingsIntro",
			(root) => {
				root.createEl("p", {
					cls: "jev-intro",
					text: t("settingsIntro"),
				});
				const status = root.createDiv({ cls: "jev-intro-status" });
				const addItem = (iconName: string, text: string, cls: string): void => {
					const item = status.createDiv({ cls: `jev-intro-item ${cls}` });
					const icon = item.createSpan({ cls: "jev-intro-icon" });
					setIcon(icon, iconName);
					item.createSpan({ cls: "jev-intro-text", text });
				};
				if (this.draft.apiKey.trim()) {
					addItem("check", t("introChecklistReady"), "is-ok");
				} else {
					addItem("alert-triangle", t("introChecklistAddKey"), "is-warn");
				}
				if (!this.draft.autoRouteEnabled) {
					addItem("power", t("introChecklistAutoOff"), "is-muted");
				}
			},
			"jev-intro-row"
		);

		sink.heading(SECTION_KEYS.api);
		this.renderApiSection(sink);

		sink.heading(SECTION_KEYS.organization);
		this.renderOrganizationSection(sink);

		sink.heading(SECTION_KEYS.categories);
		this.renderCategorySection(sink);

		sink.heading(SECTION_KEYS.auto);
		this.renderAutoSection(sink);

		sink.heading(SECTION_KEYS.deletionGate);
		this.renderDeletionSection(sink);

		sink.heading(SECTION_KEYS.block);
		this.renderBlockSection(sink);

		sink.heading(SECTION_KEYS.statusBar);
		this.renderStatusSection(sink);

		sink.heading(SECTION_KEYS.maintenance);
		this.renderMaintenanceSection(sink);

		return sink.groups;
	}

	/**
	 * 重画设置页。
	 *
	 * 声明式树由框架持有，用官方 `this.update()` 刷新。
	 * 刷新会重建整页，所以先记下滚动位置、下一帧还原，
	 * 避免改一个分类的去向后整页跳回顶部。
	 */
	private refresh(): void {
		const scrollTop = this.containerEl.scrollTop;
		this.update();
		const restore = (): void => {
			this.containerEl.scrollTop = scrollTop;
		};
		const win = typeof activeWindow !== "undefined" ? activeWindow : window;
		if (typeof win.requestAnimationFrame === "function") {
			win.requestAnimationFrame(restore);
		} else {
			window.setTimeout(restore, 0);
		}
	}

	private async commit(): Promise<void> {
		await this.plugin.saveSettings(this.draft);
	}

	private openObsidianSettingsTab(id: string): void {
		const internals = this.app as unknown as AppInternals;
		try {
			internals.setting?.open?.();
			internals.setting?.openTabById?.(id);
		} catch {
			// 内部入口不可用时静默降级
		}
	}

	/** 把只读文本框变成文件夹选择器入口：外观与其它 text-input 完全一致。 */
	private attachFolderPicker(
		input: HTMLInputElement,
		ariaLabel: string,
		onPick: (folder: string) => void
	): void {
		input.readOnly = true;
		input.addClass("text-input", "jev-folder-input");
		input.setAttribute("aria-label", ariaLabel);
		input.setAttribute("title", ariaLabel);
		const open = (): void => {
			new FolderPickerModal(this.app, this.folders, onPick).open();
		};
		input.addEventListener("click", open);
		input.addEventListener("keydown", (event) => {
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				open();
			}
		});
	}

	/** 把一个 ⋯ 图标按钮挂到设置项右侧，用来收纳同类动作 */
	private addOverflowButton(setting: Setting, items: { title: string; icon: string; onClick: () => void | Promise<void> }[]): void {
		setting.addExtraButton((b) => {
			b.setIcon("more-horizontal").setTooltip(t("moreActions"));
			b.extraSettingsEl.addClass("jev-more-btn");
			b.extraSettingsEl.setAttribute("aria-label", t("moreActions"));
			b.onClick(() => {
				const menu = new Menu();
				for (const it of items) {
					menu.addItem((item) =>
						item
							.setTitle(it.title)
							.setIcon(it.icon)
							.onClick(() => void it.onClick())
					);
				}
				const rect = b.extraSettingsEl.getBoundingClientRect();
				menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
			});
		});
	}

	// ------------------------------------------------------------- JEV 接口
	private renderApiSection(sink: SettingsBuilder): void {
		sink.row(
			"API Key",
			linkFragment(
				t("apiKeyDescBefore"),
				"console.typesafe.ai/settings/keys",
				"https://console.typesafe.ai/settings/keys",
				t("apiKeyDescAfter")
			),
			(setting) => {
				setting.addText((text) => {
					text.inputEl.type = "password";
					text.inputEl.addClass("text-input", "jev-wide-input", "jev-api-input");
					text.setPlaceholder(t("apiKeyPlaceholder"))
						.setValue(this.draft.apiKey)
						.onChange(async (v) => {
							this.draft.apiKey = v.trim();
							await this.commit();
						});
				});
			}
		);

		sink.row(
			t("settingEndpoint"),
			linkFragment(
				t("endpointDescBefore"),
				JEV_ENDPOINT,
				JEV_ENDPOINT,
				t("endpointDescAfter")
			),
			(setting) => {
				setting.addText((text) => {
					text.inputEl.addClass("text-input", "jev-api-input");
					text.setPlaceholder(JEV_ENDPOINT)
						.setValue(this.draft.apiUrl)
						.onChange(async (v) => {
							this.draft.apiUrl = v.trim() || JEV_ENDPOINT;
							await this.commit();
						});
				});
			}
		);

		sink.row(
			t("settingModel"),
			codeFragment(t("modelDescBefore"), "jev-1.13.0", t("modelDescAfter")),
			(setting) => {
				setting.addText((text) => {
					text.inputEl.addClass("text-input", "jev-api-input");
					text.setPlaceholder("jev-latest")
						.setValue(this.draft.model)
						.onChange(async (v) => {
							this.draft.model = v.trim() || "jev-latest";
							await this.commit();
						});
				});
			}
		);

		sink.row(t("settingTestConnection"), t("testConnectionDesc"), (setting) => {
			const statusEl = setting.infoEl.createDiv({ cls: "jev-inline-status" });
			const applyStatus = (): void => {
				statusEl.removeClass("is-ok", "is-error", "is-hidden");
				if (!this.testStatus) {
					statusEl.addClass("is-hidden");
					statusEl.setText("");
					return;
				}
				statusEl.addClass(`is-${this.testStatus.kind}`);
				statusEl.setText(this.testStatus.text);
			};
			applyStatus();

			setting.addButton((b) =>
				b.setButtonText(t("btnTest")).onClick(async () => {
					b.setDisabled(true).setButtonText(t("btnTesting"));
					try {
						const enabled = this.draft.categories.filter((c) => c.enabled);
						if (enabled.length < 2) {
							new Notice(t("testFewCategories"), 6000);
							return;
						}
						const decision = await this.plugin
							.getClient()
							.classify(
								{
									title: t("testSampleTitle"),
									path: t("testSamplePath"),
									content: t("testSampleContent"),
								},
								this.draft.categories,
								{ lowValueEnabled: this.draft.lowValueEnabled }
							);
						const folder = decision.targetFolder || t("vaultRoot");
						const pctValue = Math.round(decision.confidence * 100);
						this.testStatus = {
							kind: "ok",
							text: t("testConnInlineOk", {
								key: decision.categoryKey,
								label: decision.categoryLabel,
								folder,
							}),
						};
						applyStatus();
						new Notice(
							t("testOk", {
								key: decision.categoryKey,
								label: decision.categoryLabel,
								pct: pctValue,
								folder,
								model: decision.model,
							}),
							8000
						);
					} catch (error) {
						const message = error instanceof JevError ? error.message : String(error);
						this.testStatus = {
							kind: "error",
							text: t("testConnInlineFail", { message }),
						};
						applyStatus();
						new Notice(t("testFailed", { message }), 12000);
					} finally {
						b.setDisabled(false).setButtonText(t("btnTest"));
					}
				})
			);
		});
	}

	// ------------------------------------------------------------- 组织方式
	private renderOrganizationSection(sink: SettingsBuilder): void {
		sink.block("presetList", (root) => {
			root.createEl("p", {
				cls: "jev-hint",
				text: t("orgHint"),
			});

			// ---- 预设选择：真按钮行，点选只高亮，不立即生效 ----
			const list = root.createDiv({ cls: "jev-preset-list" });
			for (const preset of ORGANIZATION_PRESETS) {
				const selected = this.selectedPresetId === preset.id;
				const item = list.createDiv({ cls: "jev-preset-item" });
				if (selected) item.addClass("is-selected");

				const row = item.createDiv({ cls: "jev-preset-row" });
				const select = row.createEl("button", {
					cls: "jev-preset-select",
					attr: { type: "button", "aria-pressed": String(selected) },
				});

				// 常驻单选指示：未选空心圆，选中实心圆 + 对勾（lucide）
				const radio = select.createSpan({ cls: "jev-preset-radio" });
				radio.setAttribute("aria-hidden", "true");
				if (selected) setIcon(radio, "check");

				// 预设配色条：每个分类一个小色块（原色，便于一眼看出整套方案）
				const swatches = select.createSpan({ cls: "jev-preset-swatches" });
				swatches.setAttribute("aria-hidden", "true");
				for (const c of preset.categories) {
					const swatch = swatches.createSpan({ cls: "jev-swatch" });
					swatch.style.setProperty("--jev-cat", c.color);
				}

				const content = select.createSpan({ cls: "jev-preset-content" });
				const head = content.createSpan({ cls: "jev-preset-head" });
				head.createSpan({ cls: "jev-preset-name", text: preset.name });
				head.createSpan({
					cls: "jev-preset-meta",
					text: t("presetMeta", { count: preset.categories.length, folder: preset.inboxFolder }),
				});
				content.createSpan({ cls: "jev-preset-desc", text: preset.description });

				select.addEventListener("click", () => {
					this.selectedPresetId = preset.id;
					this.refresh();
				});

				// 折叠进二级面板：选之前就能比较完整的「分类 → 文件夹」清单
				const expanded = this.expandedPresets.has(preset.id);
				const disclosure = row.createEl("button", {
					cls: "jev-preset-disclosure",
					attr: {
						type: "button",
						"aria-expanded": String(expanded),
						"aria-label": expanded ? t("presetDetailsHide") : t("presetDetailsView"),
					},
				});
				setIcon(disclosure, "chevron-right");
				if (expanded) disclosure.addClass("is-open");
				disclosure.addEventListener("click", () => {
					if (this.expandedPresets.has(preset.id)) {
						this.expandedPresets.delete(preset.id);
					} else {
						this.expandedPresets.add(preset.id);
					}
					this.refresh();
				});

				if (expanded) {
					const details = item.createDiv({ cls: "jev-preset-details" });
					for (const c of preset.categories) {
						const detailRow = details.createDiv({ cls: "jev-preset-detail-row" });
						detailRow.createSpan({ cls: "jev-preset-detail-key", text: c.key });
						detailRow.createSpan({ cls: "jev-preset-detail-name", text: c.label });
						detailRow.createSpan({
							cls: "jev-preset-detail-folder",
							text: c.folder || t("vaultRoot"),
						});
					}
				}
			}
		});

		// ---- 应用方式（一行一控件） ----
		sink.row(t("settingApplyMode"), t("applyModeDesc"), (setting) => {
			setting.addDropdown((d) =>
				d
					.addOptions({ replace: t("optionReplace"), append: t("optionAppend") })
					.setValue(this.applyMode)
					.onChange((v) => {
						this.applyMode = v === "append" ? "append" : "replace";
					})
			);
		});

		sink.row(t("ariaCreateFolders"), t("applyCreateFoldersDesc"), (setting) => {
			setting.addToggle((toggle) =>
				toggle.setValue(this.applyCreateFolders).onChange((v) => {
					this.applyCreateFolders = v;
				})
			);
		});

		// ---- 应用（本节唯一 CTA）+ 还原（无快照时以禁用态常驻） ----
		const preset = this.selectedPresetId ? presetById(this.selectedPresetId) : undefined;
		const hasSnapshot =
			this.draft.previousCategories !== null && this.draft.previousCategories.length > 0;
		sink.row(
			t("applyBarName"),
			preset
				? t("applyBarDescWithPreset", { name: preset.name })
				: t("applyBarDescPick"),
			(setting) => {
				setting.addButton((b) =>
					b
						.setButtonText(t("btnApplyPreset"))
						.setCta()
						.setDisabled(!preset)
						.onClick(() => {
							if (preset) this.confirmApplyPreset(preset);
						})
				);
				setting.addButton((b) => {
					b.setButtonText(t("btnRestorePrevious")).setDisabled(!hasSnapshot);
					if (!hasSnapshot) b.setTooltip(t("restorePreviousNoneHint"));
					return b.onClick(() => this.confirmRestorePrevious());
				});
			}
		);
	}

	/** 应用预设前，把文件夹清单写进确认文案（含 index 目录，去重） */
	private presetFolderList(preset: PresetDefinition): string[] {
		const paths = new Set<string>();
		if (preset.inboxFolder.trim()) paths.add(preset.inboxFolder);
		for (const c of preset.categories) {
			if (c.folder.trim()) paths.add(c.folder);
		}
		return [...paths];
	}

	private confirmApplyPreset(preset: PresetDefinition): void {
		const replace = this.applyMode === "replace";
		const existingCount = this.draft.categories.length;
		const fallbackLines: string[] = replace
			? [
					t("applyReplaceLead", { count: preset.categories.length, name: preset.name }),
					...preset.categories.map(
						(c) => `${c.key} ${c.label} → ${c.folder || t("vaultRoot")}`
					),
					t("applyReplaceLine2", { count: existingCount }),
				]
			: [
					t("applyAppendLine", {
						name: preset.name,
						count: preset.categories.length,
						existing: existingCount,
						total: existingCount + preset.categories.length,
					}),
				];
		if (this.applyCreateFolders) {
			fallbackLines.push(
				t("applyCreateFoldersLine", { folders: this.presetFolderList(preset).join("、") })
			);
		}
		fallbackLines.push(t("applyIndexLine", { folder: preset.inboxFolder }));

		const body = buildFragment(fallbackLines.join("\n"), (frag) => {
			if (replace) {
				frag.createEl("p", {
					text: t("applyReplaceLead", { count: preset.categories.length, name: preset.name }),
				});
				const ul = frag.createEl("ul", { cls: "jev-confirm-list" });
				for (const c of preset.categories) {
					ul.createEl("li", {
						text: `${c.key} ${c.label} → ${c.folder || t("vaultRoot")}`,
					});
				}
				frag.createEl("p", { text: t("applyReplaceLine2", { count: existingCount }) });
			} else {
				frag.createEl("p", {
					text: t("applyAppendLine", {
						name: preset.name,
						count: preset.categories.length,
						existing: existingCount,
						total: existingCount + preset.categories.length,
					}),
				});
			}
			if (this.applyCreateFolders) {
				frag.createEl("p", {
					text: t("applyCreateFoldersLine", {
						folders: this.presetFolderList(preset).join("、"),
					}),
				});
			}
			frag.createEl("p", { text: t("applyIndexLine", { folder: preset.inboxFolder }) });
		});

		confirmAction(this.app, {
			title: replace
				? t("applyConfirmTitleReplace", { name: preset.name })
				: t("applyConfirmTitleAppend", { name: preset.name }),
			body,
			confirmText: replace ? t("confirmReplace") : t("confirmAppend"),
			// 应用预设会先存快照、可一键还原：与设置页的紫色主按钮保持一致
			tone: "primary",
			confirmIcon: "rotate-ccw",
			onConfirm: async () => {
				if (replace) {
					// 快照先行：存完再整体替换
					this.draft.previousCategories = deepCopy(this.draft.categories);
					this.draft.categories = preset.categories.map((c) => deepCopy(c));
				} else {
					const total = this.draft.categories.length + preset.categories.length;
					if (total > MAX_CATEGORIES) {
						new Notice(
							t("noticeAppendOverLimit", { total, max: MAX_CATEGORIES })
						);
						return;
					}
					const taken = new Set(this.draft.categories.map((c) => c.key));
					this.draft.categories = [
						...this.draft.categories,
						...remapPresetKeys(preset.categories, taken),
					];
				}
				if (this.applyCreateFolders) await this.createPresetFolders(preset);
				// index 目录与多收件箱保持同步
				this.draft.indexFolder = preset.inboxFolder;
				this.draft.inboxFolders = [preset.inboxFolder];
				await this.commit();
				this.selectedPresetId = null;
				this.refresh();
				new Notice(
					replace
						? t("noticePresetReplaced", { name: preset.name })
						: t("noticePresetAppended", { name: preset.name })
				);
			},
		});
	}

	/** 预建预设的文件夹：已存在则跳过；单个失败只提示，不中断整体应用 */
	private async createPresetFolders(preset: PresetDefinition): Promise<void> {
		for (const path of this.presetFolderList(preset)) {
			try {
				await this.plugin.router.ensureFolder(path);
			} catch (error) {
				new Notice(
					t("errCreateFolder", {
						path,
						message: error instanceof Error ? error.message : String(error),
					})
				);
			}
		}
	}

	private confirmRestorePrevious(): void {
		const snapshot = this.draft.previousCategories;
		if (!snapshot || snapshot.length === 0) return;
		confirmAction(this.app, {
			title: t("restorePreviousTitle"),
			body: t("restorePreviousBody", {
				snapshot: snapshot.length,
				current: this.draft.categories.length,
			}),
			confirmText: t("confirmRestore"),
			confirmIcon: "rotate-ccw",
			onConfirm: async () => {
				this.draft.categories = deepCopy(snapshot);
				this.draft.previousCategories = null;
				await this.commit();
				this.refresh();
				new Notice(t("noticeRestored"));
			},
		});
	}

	// --------------------------------------------------------- 分类与去向
	private renderCategorySection(sink: SettingsBuilder): void {
		sink.block("categoryList", (root) => {
			root.createEl("p", {
				cls: "jev-hint",
				text: t("categoriesHint"),
			});

			const wrap = root.createDiv({ cls: "jev-cat-list" });
			this.draft.categories.forEach((cat, index) => {
				this.renderCategoryCard(wrap, cat, index);
			});
		});

		sink.block("categoryActions", (root) => {
			const bar = root.createDiv({ cls: "jev-cat-actions" });

			const addBtn = bar.createEl("button", {
				cls: "jev-add-cat-btn",
				attr: { type: "button" },
			});
			const plus = addBtn.createSpan({ cls: "jev-add-cat-icon" });
			setIcon(plus, "plus");
			addBtn.createSpan({ text: t("btnAddCategory") });
			addBtn.addEventListener("click", () => {
				void this.addCategory();
			});

			const more = bar.createEl("button", {
				cls: "jev-more-btn jev-cat-overflow",
				attr: { type: "button", "aria-label": t("moreActions") },
			});
			setIcon(more, "more-horizontal");
			more.addEventListener("click", () => {
				const menu = new Menu();
				menu.addItem((item) =>
					item
						.setTitle(t("overflowResetAll"))
						.setIcon("rotate-ccw")
						.onClick(() => this.confirmResetCategories())
				);
				menu.addItem((item) =>
					item
						.setTitle(t("overflowResetNames"))
						.setIcon("type")
						.onClick(() => this.confirmResetNames())
				);
				const rect = more.getBoundingClientRect();
				menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
			});
		});
	}

	private async addCategory(): Promise<void> {
		if (this.draft.categories.length >= MAX_CATEGORIES) {
			new Notice(t("noticeMaxCategories", { max: MAX_CATEGORIES }));
			return;
		}
		const used = new Set(this.draft.categories.map((c) => c.key));
		const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
		const key = alphabet.find((k) => !used.has(k)) ?? `K${Date.now() % 1000}`;
		this.draft.categories.push({
			key,
			label: t("newCategoryName"),
			short: t("newCategoryName"),
			description: "",
			folder: "",
			tag: "",
			enabled: true,
			color: "#7F8C99",
		});
		this.expanded.add(key);
		await this.commit();
		this.refresh();
	}

	private confirmResetCategories(): void {
		confirmAction(this.app, {
			title: t("resetCategoriesTitle"),
			body: t("resetCategoriesBody"),
			confirmText: t("confirmResetCategories"),
			confirmIcon: "rotate-ccw",
			onConfirm: async () => {
				this.draft.categories = deepCopy(DEFAULT_CATEGORIES);
				this.expanded.clear();
				await this.commit();
				this.refresh();
				new Notice(t("noticeResetCategories"));
			},
		});
	}

	private confirmResetNames(): void {
		confirmAction(this.app, {
			title: t("resetNamesTitle"),
			body: t("resetNamesBody"),
			confirmText: t("confirmResetNames"),
			confirmIcon: "type",
			onConfirm: async () => {
				for (const def of DEFAULT_CATEGORIES) {
					const mine = this.draft.categories.find((c) => c.key === def.key);
					if (mine) {
						mine.label = def.label;
						mine.short = def.short;
						mine.description = def.description;
					}
				}
				await this.commit();
				this.refresh();
				new Notice(t("noticeResetNames"));
			},
		});
	}

	private renderCategoryCard(wrap: HTMLElement, cat: CategoryConfig, index: number): void {
		const card = wrap.createDiv({ cls: "jev-cat-card" });
		if (!cat.enabled) card.addClass("is-disabled");
		const isOpen = this.expanded.has(cat.key);
		if (isOpen) card.addClass("is-open");
		const bodyId = `jev-cat-body-${cat.key}`;

		// ---- 头部：统一栅格的一行（chevron / 色点 / key / 名称 / 判据摘要 / 去向 / 启用） ----
		// 注意：头部不能做成整行 <button>（行内含开关），
		// 因此用一个独立的 chevron 按钮承担展开 / 折叠。
		const head = card.createDiv({ cls: "jev-cat-head" });

		const chev = head.createEl("button", { cls: "jev-chev-btn", attr: { type: "button" } });
		if (isOpen) chev.addClass("is-open");
		chev.setAttribute("aria-expanded", String(isOpen));
		if (isOpen) chev.setAttribute("aria-controls", bodyId);
		chev.setAttribute(
			"aria-label",
			`${isOpen ? t("collapse") : t("expand")} ${cat.key} ${cat.label}`
		);
		setIcon(chev, "chevron-right");
		chev.addEventListener("click", () => {
			if (this.expanded.has(cat.key)) this.expanded.delete(cat.key);
			else this.expanded.add(cat.key);
			this.refresh();
		});

		const dot = head.createSpan({ cls: "jev-dot jev-ink" });
		// 禁用态不写 inline --jev-cat，让它回落到 :root 的中性默认色。
		if (cat.enabled) {
			dot.style.setProperty("--jev-cat", cat.color);
		}

		const keyEl = head.createSpan({ cls: "jev-cat-key", text: cat.key });
		keyEl.setAttribute("title", t("catKeyTooltip"));

		// 折叠行只显示名称文本；改名放进展开体（与判据同区）
		const nameEl = head.createSpan({ cls: "jev-cat-name", text: cat.label });
		nameEl.setAttribute("title", cat.label);

		const criteriaText = cat.description.trim();
		const criteriaEl = head.createSpan({
			cls: "jev-cat-criteria",
			text: criteriaText ? criteriaSnippet(criteriaText) : t("criteriaEmptySnippet"),
		});
		if (criteriaText) criteriaEl.setAttribute("title", criteriaText);

		const preview = head.createSpan({
			cls: "jev-cat-folder-preview",
			text: cat.folder ? `→ ${compactFolderPath(cat.folder)}` : `→ ${t("vaultRoot")}`,
		});
		preview.setAttribute("title", cat.folder || t("vaultRoot"));

		const toggleBox = head.createDiv({ cls: "jev-cat-toggle" });
		// 启用开关：Obsidian 原生外观，键盘可达
		const toggleWrap = toggleBox.createDiv({ cls: "checkbox-container" });
		if (cat.enabled) toggleWrap.addClass("is-enabled");
		const toggleId = `jev-cat-toggle-${cat.key}`;
		const toggle = toggleWrap.createEl("input", {
			attr: {
				type: "checkbox",
				id: toggleId,
				"aria-label": t("ariaEnableCategory", { key: cat.key, label: cat.label }),
			},
		});
		toggle.checked = cat.enabled;
		// 点容器任意位置都切换（原生 checkbox 被样式隐藏，只有左侧 16px 可命中）
		toggleWrap.addEventListener("click", (event) => {
			if (event.target !== toggle) toggle.click();
		});
		// 同上：DOM 事件监听器不消费 Promise，用 void 显式标注。
		let toggleLabelEl: HTMLElement | null = null;
		toggleLabelEl = toggleBox.createEl("label", {
			cls: "jev-toggle-label",
			text: cat.enabled ? t("enable") : t("disable"),
			attr: { for: toggleId },
		});
		toggle.addEventListener("change", () => {
			cat.enabled = toggle.checked;
			// Obsidian 开关的视觉状态类：缺它时滑块永远显示为关
			toggleWrap.toggleClass("is-enabled", cat.enabled);
			// 只切换禁用类，避免重渲染导致焦点丢失；颜色由 CSS 接管
			card.toggleClass("is-disabled", !cat.enabled);
			if (toggleLabelEl) {
				toggleLabelEl.setText(cat.enabled ? t("enable") : t("disable"));
			}
			// 启用时补回 inline 颜色，禁用时移除让它回落到中性默认色
			if (cat.enabled) {
				dot.style.setProperty("--jev-cat", cat.color);
			} else {
				dot.style.removeProperty("--jev-cat");
			}
			void this.commit();
		});

		if (!isOpen) return;

		// ---- 展开区：编辑职责（改名的输入框在这里） ----
		const body = card.createDiv({ cls: "jev-cat-body" });
		body.setAttribute("id", bodyId);
		if (!cat.enabled) body.addClass("is-disabled");

		if (!cat.enabled) {
			const disabledNote = body.createDiv({ cls: "jev-cat-disabled-note" });
			const disabledIcon = disabledNote.createSpan({ cls: "jev-cat-disabled-icon" });
			setIcon(disabledIcon, "power");
			disabledNote.createSpan({ text: t("categoryDisabledNote") });
		}

		const addBodyRow = (
			name: string,
			desc: string | undefined,
			build: (setting: Setting) => void
		): void => {
			addSettingRow(body, name, desc, (setting) => {
				build(setting);
				if (!cat.enabled) {
					setting.settingEl.addClass("jev-row-disabled");
					setting.setDisabled(true);
				}
			});
		};

		addBodyRow(t("settingCategoryName"), undefined, (setting) => {
			setting.addText((text) => {
				text.inputEl.addClass("text-input", "jev-cat-body-input");
				text.setValue(cat.label).onChange((v) => {
					cat.label = v.trim() || cat.label;
					if (!cat.short) cat.short = cat.label;
					nameEl.setText(cat.label);
					nameEl.setAttribute("title", cat.label);
					void this.commit();
				});
			});
		});

		addBodyRow(t("settingTargetFolder"), t("targetFolderDesc"), (setting) => {
			setting.addText((text) => {
				text.setValue(cat.folder || t("rootParens"));
				this.attachFolderPicker(
					text.inputEl,
					t("ariaPickFolder", { label: cat.label }),
					(folder) => {
						cat.folder = folder;
						void this.commit().then(() => this.refresh());
					}
				);
			});
		});

		addBodyRow(t("settingCriteria"), t("criteriaDesc"), (setting) => {
			setting.addTextArea((text) => {
				text.inputEl.rows = 4;
				text.inputEl.addClass("text-input", "jev-wide-input");
				text.setValue(cat.description).onChange((v) => {
					cat.description = v;
					const next = v.trim();
					criteriaEl.setText(next ? criteriaSnippet(next) : t("criteriaEmptySnippet"));
					if (next) criteriaEl.setAttribute("title", next);
					void this.commit();
				});
			});
		});

		addBodyRow(t("settingShortName"), t("shortNameDesc"), (setting) => {
			setting.addText((text) => {
				text.inputEl.addClass("text-input");
				text.setValue(cat.short).onChange((v) => {
					cat.short = v.trim() || cat.label;
					void this.commit();
				});
			});
		});

		addBodyRow(t("settingTag"), t("tagDesc"), (setting) => {
			setting.addText((text) => {
				text.inputEl.addClass("text-input");
				text.setValue(cat.tag).onChange((v) => {
					cat.tag = v.trim();
					void this.commit();
				});
			});
		});

		let hexEl: HTMLElement | null = null;
		addBodyRow(t("settingColor"), t("colorDesc"), (setting) => {
			setting.addText((text) => {
				text.inputEl.type = "color";
				text.inputEl.addClass("jev-color-input");
				text.setValue(cat.color).onChange((v) => {
					cat.color = v;
					// 禁用时不要写 inline --jev-cat ——
					// 否则会绕过禁用态的灰色（那条 CSS 规则只在没有 inline 值时生效）
					if (cat.enabled) {
						dot.style.setProperty("--jev-cat", v);
					}
					hexEl?.setText(v.toUpperCase());
					void this.commit();
				});
				hexEl = text.inputEl.parentElement?.createSpan({
					cls: "jev-color-hex",
					text: cat.color.toUpperCase(),
				}) ?? null;
			});
		});

		// 排序与删除：独立一行，与常规编辑项分开；删除与排序物理隔离
		addBodyRow(t("settingOrderAndDelete"), t("orderDeleteDesc"), (setting) => {
			setting.addExtraButton((b) => {
				b.setIcon("arrow-up")
					.setTooltip(t("tooltipMoveUp"))
					.onClick(async () => {
						if (index === 0) return;
						const arr = this.draft.categories;
						[arr[index - 1], arr[index]] = [arr[index], arr[index - 1]];
						await this.commit();
						this.refresh();
					});
				b.extraSettingsEl.addClass("jev-order-btn");
			});
			setting.addExtraButton((b) => {
				b.setIcon("arrow-down")
					.setTooltip(t("tooltipMoveDown"))
					.onClick(async () => {
						const arr = this.draft.categories;
						if (index >= arr.length - 1) return;
						[arr[index + 1], arr[index]] = [arr[index], arr[index + 1]];
						await this.commit();
						this.refresh();
					});
				b.extraSettingsEl.addClass("jev-order-btn");
			});
			setting.addExtraButton((b) => {
				b.setIcon("trash")
					.setTooltip(t("tooltipDelete"))
					.onClick(async () => {
						if (this.draft.categories.length <= 2) {
							new Notice(t("noticeMinCategories"));
							return;
						}
						const target = this.draft.categories[index];
						if (!target) return;
						const folderLabel = target.folder || t("vaultRoot");
						const targetCriteria =
							target.description.trim() || t("deleteCategoryCriteriaEmpty");
						const fallback = [
							t("deleteCategoryLead", { key: target.key, label: target.label }),
							`${t("deleteCategoryCriteriaLabel")}: ${targetCriteria}`,
							t("deleteCategoryFolderLine", { folder: folderLabel }),
							t("deleteCategoryRestoreHint"),
						].join("\n");
						const body = buildFragment(fallback, (frag) => {
							frag.createEl("p", {
								text: t("deleteCategoryLead", {
									key: target.key,
									label: target.label,
								}),
							});
							const section = frag.createDiv({ cls: "jev-confirm-section" });
							section.createDiv({
								cls: "jev-confirm-label",
								text: t("deleteCategoryCriteriaLabel"),
							});
							section.createDiv({
								cls: "jev-confirm-preview",
								text: targetCriteria,
							});
							frag.createEl("p", {
								text: t("deleteCategoryFolderLine", { folder: folderLabel }),
							});
							frag.createEl("p", { text: t("deleteCategoryRestoreHint") });
						});
						confirmAction(this.app, {
							title: t("deleteCategoryTitleFor", {
								key: target.key,
								label: target.label,
							}),
							body,
							confirmText: t("confirmDeleteCategory"),
							confirmIcon: "trash-2",
							onConfirm: async () => {
								const at = this.draft.categories.indexOf(target);
								if (at === -1) return;
								// 删除前留快照，复用「还原上一次组织方式」
								this.draft.previousCategories = deepCopy(this.draft.categories);
								this.draft.categories.splice(at, 1);
								if (this.draft.deletionCategoryKey === target.key) {
									this.draft.deletionCategoryKey = null;
								}
								this.expanded.delete(target.key);
								await this.commit();
								this.refresh();
								new Notice(
									t("noticeCategoryDeleted", {
										key: target.key,
										label: target.label,
									})
								);
							},
						});
					});
				b.extraSettingsEl.addClass("jev-order-btn", "jev-delete-btn");
			});
		});
	}

	// ------------------------------------------------------------ 自动分流
	private renderAutoSection(sink: SettingsBuilder): void {
		sink.row(t("settingMoveOnJudge"), t("moveOnJudgeDesc"), (setting) => {
			setting.addToggle((toggle) =>
				toggle.setValue(this.draft.moveOnJudge).onChange(async (v) => {
					this.draft.moveOnJudge = v;
					await this.commit();
				})
			);
		});

		sink.row(
			t("settingAutoRoute"),
			this.draft.autoRouteEnabled ? t("autoRouteDesc") : t("autoRouteDescOff"),
			(setting) => {
				setting.addToggle((toggle) =>
					toggle.setValue(this.draft.autoRouteEnabled).onChange(async (v) => {
						this.draft.autoRouteEnabled = v;
						await this.commit();
						this.plugin.refreshStatusBar();
						this.refresh();
					})
				);
			}
		);

		const autoOff = !this.draft.autoRouteEnabled;

		sink.row(t("settingWatchScope"), t("watchScopeDesc"), (setting) => {
			setting.addDropdown((d) =>
				d
					.addOptions({
						inbox: t("optionWatchInbox"),
						vault: t("optionWatchVault"),
					})
					.setValue(this.draft.watchScope)
					.onChange(async (v) => {
						this.draft.watchScope = v as JevSettings["watchScope"];
						await this.commit();
						this.refresh();
					})
			);
			if (autoOff) disableRow(setting);
		});

		if (this.draft.watchScope === "inbox") {
			sink.row(
				t("settingIndexFolder"),
				clickableFragment(
					t("indexFolderDescBefore"),
					t("settingFilesLinks"),
					() => this.openObsidianSettingsTab("file"),
					t("indexFolderDescAfter")
				),
				(setting) => {
					setting.addText((text) => {
						text.setValue(this.draft.indexFolder || t("rootParens"));
						this.attachFolderPicker(
							text.inputEl,
							t("settingIndexFolder"),
							(folder) => {
								const clean = folder.trim();
								if (!clean) return;
								this.draft.indexFolder = clean;
								// indexFolder 与 inboxFolders 保持同步（多收件箱是高级用法，不再从 UI 暴露）
								this.draft.inboxFolders = [clean];
								void this.commit().then(() => this.refresh());
							}
						);
					});
					if (autoOff) disableRow(setting);
				}
			);
		}

		sink.row(t("settingDelay"), t("delayDesc"), (setting) => {
			addPreciseSlider(setting, {
				min: 1,
				max: 60,
				step: 1,
				value: Math.round(this.draft.autoRouteDelayMs / 1000),
				digits: 0,
				onChange: async (v) => {
					this.draft.autoRouteDelayMs = v * 1000;
					await this.commit();
				},
			});
			if (autoOff) disableRow(setting);
		});

		sink.row(t("settingConfirm"), t("confirmDesc"), (setting) => {
			setting.addToggle((toggle) =>
				toggle.setValue(this.draft.autoRouteRequireConfirm).onChange(async (v) => {
					this.draft.autoRouteRequireConfirm = v;
					await this.commit();
				})
			);
			if (autoOff) disableRow(setting);
		});

		sink.row(t("settingMinChars"), t("minCharsDesc"), (setting) => {
			setting.addText((text) => {
				text.inputEl.addClass("text-input");
				text.setValue(String(this.draft.minChars)).onChange(async (v) => {
					const n = Number.parseInt(v, 10);
					this.draft.minChars = Number.isFinite(n) && n >= 0 ? n : 12;
					await this.commit();
				});
			});
			if (autoOff) disableRow(setting);
		});

		sink.row(t("settingConfidence"), t("confidenceDesc"), (setting) => {
			addPreciseSlider(setting, {
				min: 0.1,
				max: 0.9,
				step: 0.05,
				value: this.draft.confidenceThreshold,
				digits: 2,
				onChange: async (v) => {
					this.draft.confidenceThreshold = v;
					await this.commit();
				},
			});
			if (autoOff) disableRow(setting);
		});

		sink.row(t("settingMargin"), t("marginDesc"), (setting) => {
			addPreciseSlider(setting, {
				min: 1,
				max: 5,
				step: 0.1,
				value: this.draft.marginThreshold,
				digits: 1,
				onChange: async (v) => {
					this.draft.marginThreshold = v;
					await this.commit();
				},
			});
			if (autoOff) disableRow(setting);
		});

		sink.row(t("settingLowValue"), t("lowValueDesc"), (setting) => {
			setting.addToggle((toggle) =>
				toggle.setValue(this.draft.lowValueEnabled).onChange(async (v) => {
					this.draft.lowValueEnabled = v;
					await this.commit();
				})
			);
			if (autoOff) disableRow(setting);
		});
	}

	// -------------------------------------------------------- 删除类安全闸
	private renderDeletionSection(sink: SettingsBuilder): void {
		const missing = resolveDeletionKey(this.draft) === null;

		sink.row(
			t("settingDeletionCategory"),
			missing ? t("deletionCategoryDescNone") : t("deletionCategoryDesc"),
			(setting) => {
				if (missing) {
					setting.settingEl.addClass("jev-row-warning");
					// 图标塞进描述文字行内（而不是追加到 infoEl 末尾掉到下一行）
					const descEl = setting.descEl as HTMLElement | undefined;
					const host = descEl ?? setting.infoEl;
					const icon = host.createSpan({ cls: "jev-warn-icon" });
					setIcon(icon, "alert-triangle");
					if (descEl && typeof descEl.prepend === "function") {
						descEl.prepend(icon);
					}
				}
				setting.addDropdown((d) => {
					const options: Record<string, string> = {
						"": t("optionDeletionCategoryNone"),
					};
					for (const c of this.draft.categories) {
						if (!c.enabled) continue;
						options[c.key] = `${c.key} ${c.label}`;
					}
					const current = this.draft.deletionCategoryKey ?? "";
					d.addOptions(options);
					d.setValue(current in options ? current : "");
					d.onChange(async (v) => {
						this.draft.deletionCategoryKey = v === "" ? null : v;
						await this.commit();
						this.refresh();
					});
				});
			}
		);

		const deletionKey = resolveDeletionKey(this.draft);
		const deletionCategory = deletionKey
			? this.draft.categories.find((c) => c.key === deletionKey)
			: undefined;
		let deletionDesc = t("deletionDescNone");
		if (!missing) {
			if (this.draft.deletionHandling === "mark") deletionDesc = t("deletionDescMark");
			else if (this.draft.deletionHandling === "move") {
				deletionDesc = t("deletionDescMove", {
					folder: deletionCategory?.folder || t("vaultRoot"),
				});
			} else deletionDesc = t("deletionDescIgnore");
		}

		sink.row(t("settingDeletion"), deletionDesc, (setting) => {
			setting.addDropdown((d) =>
				d
					.addOptions({
						mark: t("optionDeletionMark"),
						move: t("optionDeletionMove"),
						ignore: t("optionDeletionIgnore"),
					})
					.setValue(this.draft.deletionHandling)
					.onChange(async (v) => {
						this.draft.deletionHandling = v as JevSettings["deletionHandling"];
						await this.commit();
						this.refresh();
					})
			);
			if (missing) disableRow(setting);
		});
	}

	// -------------------------------------------------------- 判断信息块
	private renderBlockSection(sink: SettingsBuilder): void {
		const blockOff = !this.draft.blockEnabled;

		sink.row(t("settingBlockEnabled"), t("blockEnabledDesc"), (setting) => {
			setting.addToggle((toggle) =>
				toggle.setValue(this.draft.blockEnabled).onChange(async (v) => {
					this.draft.blockEnabled = v;
					await this.commit();
					this.refresh();
				})
			);
		});

		sink.row(t("settingPlacement"), t("settingPlacementDesc"), (setting) => {
			setting.settingEl.addClass("jev-sub-row");
			setting.addDropdown((d) =>
				d
					.addOptions({ top: t("optionTop"), bottom: t("optionBottom") })
					.setValue(this.draft.blockPlacement)
					.onChange(async (v) => {
						this.draft.blockPlacement = v as JevSettings["blockPlacement"];
						await this.commit();
					})
			);
			if (blockOff) disableRow(setting);
		});

		sink.row(t("settingBlockStyle"), t("blockStyleDesc"), (setting) => {
			setting.settingEl.addClass("jev-sub-row");
			setting.addDropdown((d) =>
				d
					.addOptions({
						callout: t("optionCallout"),
						details: t("optionDetails"),
						quote: t("optionQuote"),
					})
					.setValue(this.draft.blockStyle)
					.onChange(async (v) => {
						this.draft.blockStyle = v as JevSettings["blockStyle"];
						await this.commit();
					})
			);
			if (blockOff) disableRow(setting);
		});

		sink.row(t("settingShowProbabilities"), t("showProbabilitiesDesc"), (setting) => {
			setting.settingEl.addClass("jev-sub-row");
			setting.addToggle((toggle) =>
				toggle.setValue(this.draft.blockShowProbabilities).onChange(async (v) => {
					this.draft.blockShowProbabilities = v;
					await this.commit();
				})
			);
			if (blockOff) disableRow(setting);
		});

		sink.row(t("settingFrontmatter"), t("frontmatterDesc"), (setting) => {
			setting.addToggle((toggle) =>
				toggle.setValue(this.draft.writeFrontmatter).onChange(async (v) => {
					this.draft.writeFrontmatter = v;
					await this.commit();
				})
			);
		});
	}

	// ------------------------------------------------------------- 状态栏
	private renderStatusSection(sink: SettingsBuilder): void {
		sink.row(t("settingStatusBar"), t("statusBarDesc"), (setting) => {
			setting.addToggle((toggle) =>
				toggle.setValue(this.draft.statusBarEnabled).onChange(async (v) => {
					this.draft.statusBarEnabled = v;
					await this.commit();
					this.plugin.refreshStatusBar();
				})
			);
		});

		sink.row(t("settingClearMs"), t("clearMsDesc"), (setting) => {
			setting.addText((text) => {
				text.inputEl.addClass("text-input");
				text.setValue(String(Math.round(this.draft.statusBarClearMs / 1000))).onChange(
					async (v) => {
						const n = Number.parseInt(v, 10);
						this.draft.statusBarClearMs =
							Number.isFinite(n) && n >= 0 ? n * 1000 : 12000;
						await this.commit();
					}
				);
			});
		});
	}

	// ---------------------------------------------------------- 缓存与重置
	private renderMaintenanceSection(sink: SettingsBuilder): void {
		sink.row(t("settingCacheMinutes"), t("cacheDesc"), (setting) => {
			setting.addText((text) => {
				text.inputEl.addClass("text-input");
				text.setValue(String(this.draft.cacheMinutes)).onChange(async (v) => {
					const n = Number.parseInt(v, 10);
					this.draft.cacheMinutes = Number.isFinite(n) && n >= 0 ? n : 30;
					await this.commit();
				});
			});
		});

		// 低危：直接执行 + 提示里给「撤销」，不弹确认框
		sink.row(
			t("settingClearCache"),
			t("clearCacheDesc", { count: this.plugin.cacheSize() }),
			(setting) => {
				setting.addButton((b) =>
					b
						.setButtonText(t("clearCacheBtn"))
						.onClick(() => this.clearCacheWithUndo())
				);
			}
		);

		// 高危：不可逆且丢 API Key 与手写判据 —— 单独模板（勾选后果才解锁）
		sink.row(t("settingRestoreAll"), t("restoreAllDesc"), (setting) => {
			setting.addButton((b) =>
				b
					.setButtonText(t("confirmRestoreAllBtn"))
					.setDestructive()
					.onClick(() => this.confirmRestoreAll())
			);
		});
	}

	private clearCacheWithUndo(): void {
		const count = this.plugin.cacheSize();
		if (count === 0) {
			new Notice(t("noticeCacheEmpty"));
			return;
		}
		const snapshot = this.plugin.cacheSnapshot();
		this.plugin.clearCache();
		showActionNotice(
			t("noticeCacheClearedCount", { count }),
			t("undoLabel"),
			() => {
				this.plugin.restoreCache(snapshot);
				new Notice(t("noticeCacheRestored"));
				this.refresh();
			},
			8000
		);
		this.refresh();
	}

	private confirmRestoreAll(): void {
		const count = this.draft.categories.length;
		const lines = [
			t("restoreAllLineApiKey"),
			t("restoreAllLineCategories", { count }),
			t("restoreAllLineSettings"),
			t("restoreAllLineCache"),
			t("restoreAllLineIrreversible"),
		];
		const body = buildFragment(lines.join("\n"), (frag) => {
			const ul = frag.createEl("ul", { cls: "jev-confirm-list" });
			for (const line of lines.slice(0, -1)) {
				ul.createEl("li", { text: line });
			}
			frag.createEl("p", { text: lines[lines.length - 1] });
		});
		confirmHighRiskAction(this.app, {
			title: t("restoreAllTitle"),
			body,
			checkboxLabel: t("restoreAllCheckbox"),
			confirmText: t("confirmRestoreAllBtn"),
			onConfirm: async () => {
				this.draft = deepCopy(DEFAULT_SETTINGS);
				await this.commit();
				this.plugin.clearCache();
				this.refresh();
				new Notice(t("noticeAllRestored"));
			},
		});
	}
}
