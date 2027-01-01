import { moment } from "obsidian";

/**
 * i18n：按 Obsidian UI 语言返回文案。
 * moment.locale() 返回 Obsidian 当前界面语言（"en"、"zh-cn" 等），
 * 插件自动跟随，无需用户在设置里再选一次。
 *
 * t() 支持模板插值（{name} 形式），用 split/join 替换以兼容低版本 target。
 * 数据层默认内容（DEFAULT_CATEGORIES、VALUE_LEVELS、预设方案）不在这里，
 * 它们由 constants.ts / presets.ts 在模块加载时按 uiIsZh() 选择 zh/en 快照。
 */

const en = {
	// ---- 通用 ----
	vaultRoot: "vault root",
	rootParens: "(vault root)",
	cancel: "Cancel",
	moreActions: "More actions",
	expand: "Expand",
	collapse: "Collapse",
	enable: "Enabled",
	disable: "Disabled",
	folderMissing: " (missing)",

	// ---- 命令与菜单 ----
	cmdRouteSuggest: "Suggest a destination for the current note",
	cmdRouteMove: "Judge and move the current note",
	cmdJudgeOnly: "Judge current note only (no move)",
	cmdPickNote: "Judge a note…",
	cmdScanInbox: "Scan inbox and process in bulk",
	cmdAcceptLast: "Accept last suggestion and move the note",
	cmdUndoLast: "Undo last route",
	cmdShowDecision: "Show last decision details",
	cmdEnableAutoRoute: "Enable auto routing",
	cmdDisableAutoRoute: "Disable auto routing",
	notePickerPlaceholder: "Pick a note to judge…",
	notePickerEmpty: "No matching notes",
	ribbonScan: "JEV: scan inbox and process",
	menuSuggest: "JEV: judge and suggest",
	menuJudgeOnly: "JEV: judge only (no move)",
	menuMoveTo: "JEV: move to folder…",

	// ---- 状态栏 ----
	statusReady: "Ready",
	statusHint: "View decision details",
	ariaShowDecision: "Show last decision details",
	ariaOpenSettings: "Open plugin settings",
	statusIdleAutoRoute: "JEV · auto",
	undoLabel: "Undo",
	ariaUndo: "Undo last route",
	acceptLabel: "Accept",
	ariaAccept: "Accept suggestion: move to {folder}",
	statusAnalyzing: "Analyzing: {name}",
	statusTooShort: "Too short, skipped",
	statusMissingKey: "Missing API Key",
	statusJudgeFailed: "Judgment failed",
	statusMovedTo: "Moved to {folder}",
	statusMoveCancelled: "Move cancelled",
	statusAlreadyAtTarget: "Already in the target folder",
	statusMoveFailed: "Move failed",
	statusAutoRouteOn: "Auto routing on",
	statusAutoRouteOff: "Auto routing off",
	statusUndone: "Undone last route",
	statusUndoFailed: "Undo failed",
	statusScanSuggest: "Scan done, {count} suggestions",
	statusScanMoved: "Scan done, {count} moved",

	// ---- 通知 ----
	noticeMissingKey: "No API Key yet — judging is unavailable.",
	noticeOpenSettings: "Open settings",
	noticeAutoRouteOn: "Auto routing on: new notes in {folders} will be judged automatically.",
	noticeAutoRouteOnAction: "Turn off",
	noticeAutoRouteOff: "Auto routing disabled",
	noticeJudgeFailed: "JEV judgment failed: {message}",
	noticeNoteMissing: "Can't find this note (it may have been moved or deleted).",
	noticeRouted: "Routed: {key} {label} ({pct}%) → {folder}",
	noticeRoutedRenamed:
		"Routed: {key} {label} ({pct}%) → {folder}, renamed to {name} to avoid a name conflict",
	noticeRoutedOverwritten:
		"Routed: {key} {label} ({pct}%) → {folder}; the existing note of the same name was moved to trash",
	noticeMarkedOnly: "Marked but not moved: {reason}",
	noticeMovedTo: "Moved to {folder}",
	noticeMovedToRenamed:
		"Moved to {folder} and renamed to {name} to avoid a name conflict",
	noticeMovedToOverwritten:
		"Moved to {folder}; the existing note of the same name was moved to trash",
	noticeMoveCancelled: "Move cancelled (name conflict).",
	noticeDeletionCategoryMissing:
		'No deletion category is set or it is disabled, so the "should delete" handling is not active. Set it under Settings → JEV Inbox Router → Auto routing.',
	noticeMoveFailed: "Move failed: {message}",
	noticeInboxEmpty:
		'No Markdown notes to process in "{folders}" (only .md files, and content must exceed {minChars} characters).',
	noticeInboxEmptyAction: "Change watch scope",
	noticeScanProgress: "JEV processing… {index}/{total}\n{path}",
	noticeScanSuggest:
		"Scan complete: {total} notes · {suggested} suggestions · {skipped} skipped · {failed} failed",
	noticeScanMoved:
		"Scan complete: {total} notes · {moved} moved · {marked} marked only · {skipped} skipped · {failed} failed",
	noticeNothingToUndoEmpty: "Nothing has been routed yet, so there is nothing to undo.",
	noticeNothingToUndoExhausted: "All of the last {max} routing records have been undone.",
	noticeNothingToUndoHint: "Only the most recent {max} routes survive a plugin restart.",
	noticeUndone: "Undone: {path} → {previousPath}",
	noticeUndoneKeptEdits:
		"Moved back: {path} → {previousPath} (content kept — the note was edited after routing)",
	noticeUndoFailed:
		"Undo failed: {path} not found (it may have been moved or deleted).",
	noticeUndoRetry:
		"Undo could not finish for {path}: {reason}. Fix it and run Undo again.",
	noticeUndoRetryMissing: "the file no longer exists",
	noticeUndoRetryConflict: "another file now occupies the original path",
	noticeUndoRetryError: "the file could not be moved back",
	noticeNoDecisionYet:
		"No decision yet. Open a note, then run “Suggest a destination for the current note”.",
	noticeOpenCommandPalette: "Open command palette",
	noticeCacheEmpty: "The cache is empty — nothing to clear.",
	noticeCacheClearedCount: "Cleared {count} cached decisions.",
	noticeCacheRestored: "Cache restored.",
	noticeMobileUndoText: "Moved to {folder}.",
	noticeMobileAcceptText: "Suggested: move {name} to {folder}.",
	noticeMobileUndoLabel: "Undo",
	noticeMobileAcceptLabel: "Accept",
	noticeBlockRemoved: "Decision block removed.",
	manualKey: "Custom",
	manualLabel: "Manually assigned",

	// ---- rules.ts：门槛与状态栏 ----
	gateConfidenceLow: "Confidence {p}% is below the {threshold}% threshold",
	gateMarginLow:
		"Top pick leads by only {margin}×, below the {threshold}× threshold",
	statusMoved: "{short} {pct} → {folder}",
	statusUncertain: "{short} {pct} uncertain",
	statusAtTarget: "{short} already at target",
	suggestAtTarget: "Already in {folder}",
	suggestOk: "Suggest {short} {pct} → {target}",
	suggestUncertain: "Suggest {short} {pct} uncertain → {target}",

	// ---- router.ts：拦截原因 ----
	blockedDeletionIgnore:
		'This note was judged as "should delete"; the current setting is to leave it untouched',
	blockedDeletionMark:
		'This note was judged as "should delete"; marked but not moved (the plugin never deletes files)',
	blockedSuggestionMode:
		"Suggestion mode: not moved (accept the suggestion or run the move command)",
	blockedMoveCancelled: "Name conflict: the move was cancelled",

	// ---- note-writer.ts：判断块 ----
	blockTitle: "JEV routing decision → {key} {label}",
	detailsSummary: "{title} ({pct})",
	blockDestination: "**Destination**: {key} {label} → {target}",
	notMovedSuffix: " (not moved)",
	blockConfidence:
		"**Confidence**: {pct} · threshold {threshold} · margin {margin}",
	blockValue: "**Long-term value**: {index}/{total} — {level}",
	blockProbabilities: "**Probability distribution**: {distribution}",
	blockBlockedReason: "**Why not moved**: {reason}",
	blockRenamedConflict: "**File name**: renamed to {name} to avoid a name conflict",
	blockModel: "**Judged by**: {model} · {time}",
	marginFarAbove: "far above runner-up",

	// ---- modals.ts ----
	decisionTitle: "JEV routing decision",
	decisionNoteMissing:
		"The note this decision belongs to is no longer in the vault, so it cannot be moved.",
	decisionCriteriaLabel: "Criteria (sent to the model)",
	decisionCriteriaEmpty: "(No criteria written — the category name is used.)",
	decisionCriteriaCopy: "Copy criteria",
	decisionCriteriaCopied: "Criteria copied.",
	decisionDiagnosticsCopy: "Copy diagnostics",
	decisionDiagnosticsCopied: "Diagnostics copied.",
	decisionDiagnostics:
		"Model: {model}\nInput tokens: {tokens}\nSelf-reported confidence: {conf}\nJudged at: {time}",
	decisionFootTime: "Judged at {time}",
	decisionValueNote: "For reference only — does not affect whether the note is moved.",
	copyFailed: "Copy failed — select the text manually.",
	btnStay: "Leave it for now",
	kvConfidence: "Confidence",
	kvMargin: "Margin",
	kvValue: "Long-term value",
	confidenceValue: "{value} (threshold {threshold})",
	marginValue: "{value} (threshold {threshold})",
	valueNotAssessed: "Not assessed",
	gatePassed: "Passed both gates",
	gateNotPassed: "Not met",
	ctaMoveTo: "Move to {folder}",
	ctaMoveToRoot: "Move to vault root",
	btnOther: "Choose another…",
	menuReroute: "Re-judge",
	menuRemoveBlock: "Remove decision block",
	pickerTitle: "Choose a destination category",
	pickerMovingPrefix: "Moving:",
	pickerOriginalTag: "Current",
	pickerCriteriaFallback: "No criteria — judged by category name",
	pickerDeletionNotice:
		'This is the "should delete" category: choosing it here moves the file directly and does not apply the auto-routing deletion handling.',
	pickerSearchPlaceholder: "Filter categories…",
	pickerEmptyNone: "There are no categories yet.",
	pickerEmptyDisabled: "All {count} categories are disabled.",
	pickerOpenSettings: "Open category settings",
	folderPickerPlaceholder: "Type to filter…",
	conflictTitle: "A note with the same name already exists",
	conflictMoveLine: 'Moving "{note}" to {folder}.',
	conflictExistsLine: '"{name}" already exists there.',
	conflictRenameLine:
		'Keep both renames the incoming note to "{renamed}" and keeps the existing one.',
	conflictOverwriteLine: 'Overwrite moves the existing "{name}" to the trash.',
	conflictCancel: "Skip this note (leave it in place)",
	conflictOverwrite: "Overwrite (old note to trash)",
	conflictRename: "Keep both (rename new)",
	removeBlockTitle: "Remove decision block",
	removeBlockBody:
		'Remove the JEV decision block from "{name}"? Its destination, confidence and probability rows are deleted from the note text; Undo last route cannot restore the block.',
	confirmRemoveBlock: "Remove block",

	// ---- jev-client.ts ----
	truncatedOmitted: "… ({count} characters omitted here) …",
	errNetwork: "Network request failed: {text}",
	err401: "API Key invalid or expired (401)",
	err403:
		"Access denied (403). Check whether your account has been admitted from the waitlist.",
	err422: "Request body validation failed (422): {text}",
	err429: "Rate limited (429), try again later",
	err529: "TypeSafe overloaded (529), try again later",
	errHttp: "JEV request failed ({status}): {text}",
	errRequestFailed: "JEV request failed",
	errJevReturned: "JEV returned an error: {json}",
	errNoApiKey:
		"API Key is not set. Fill it in under Settings → JEV Inbox Router → JEV API.",
	errNeedTwoCategories:
		"At least 2 enabled categories are required for a single-choice judgment.",
	questionCategory:
		"Which category does this note essentially belong to? Judge only by its content; do not judge its writing quality, and do not assume a short note is worthless.",
	questionValue:
		"How much long-term value does this note have for its owner?",
	errNoValidCategory:
		"JEV did not return a valid category result. Check the category configuration.",
	errUnknownCategory:
		'JEV returned an unknown category "{key}". Check whether the category configuration was just changed.',

	// ---- settings-tab.ts ----
	settingsIntro:
		"JEV does one thing: decide which category a note belongs to, then send it to the matching folder. It never rewrites, expands or summarizes your content.",
	introChecklistAddKey: "Still missing: API Key — fill it in and test the connection to get started.",
	introChecklistReady: "API Key is set.",
	introChecklistAutoOff: "Auto routing is off — notes are only judged when you run a command.",
	sectionApi: "JEV API",
	apiKeyPlaceholder: "apikey_… or sk-…",
	apiKeyDescBefore: "Your TypeSafe key, get one at ",
	apiKeyDescAfter: ". Stored in plain text in this plugin's data.json, never uploaded anywhere else.",
	settingEndpoint: "Endpoint",
	endpointDescBefore: "Default ",
	endpointDescAfter: ". Only change this when using your own proxy.",
	settingModel: "Model",
	modelDescBefore: "jev-latest follows the newest version; you can also pin a version such as ",
	modelDescAfter: ".",
	settingTestConnection: "Test connection",
	testConnectionDesc:
		"Sends a sample note to JEV to verify the key, endpoint and category setup.",
	testConnInlineOk: "Last test: passed ({key} {label} → {folder})",
	testConnInlineFail: "Last test: failed ({message})",
	btnTest: "Test",
	btnTesting: "Testing…",
	testSampleTitle: "Product review tomorrow",
	testSamplePath: "Inbox/Product review tomorrow.md",
	testSampleContent:
		"Tomorrow at ten I'll walk the CTO through the Q3 roadmap; I need to finish the competitor-comparison slide beforehand, and remember to ask when the budget gets approved.",
	testOk:
		"Connection OK: {key} {label} ({pct}%) → {folder}\nModel {model}",
	testFewCategories:
		"Note: fewer than 2 enabled categories will fail in real use.",
	testFailed: "Test failed: {message}",

	sectionOrganization: "Organization",
	orgHint:
		"Built-in presets based on mainstream knowledge-management methods; you can fine-tune every category later under \"Categories & destinations\". Click a preset to select it, then press Apply below to take effect.",
	presetMeta: "{count} categories · → {folder}",
	settingApplyMode: "Apply mode",
	applyModeDesc:
		"Replace (recommended) overwrites your current categories with the preset (a snapshot is saved first, restorable with one click); append keeps your categories and adds the preset after them.",
	optionReplace: "Replace existing categories",
	optionAppend: "Append as new categories",
	ariaCreateFolders: "Also create the preset's folders",
	applyCreateFoldersDesc: "When on, applying a preset also creates any missing folders.",
	presetDetailsView: "View categories",
	presetDetailsHide: "Hide categories",
	applyBarName: "Apply preset",
	applyBarDescWithPreset:
		"Will apply: {name}. A confirmation lists exactly what changes before applying.",
	applyBarDescPick: "Pick a preset above first.",
	btnApplyPreset: "Apply selected preset",
	btnRestorePrevious: "Restore previous organization",
	restorePreviousNoneHint:
		"No snapshot to restore yet — it appears after applying a preset or deleting a category.",
	applyReplaceLead: 'This replaces your {count} categories with the "{name}" preset:',
	applyReplaceLine2:
		"Your current {count} categories are saved as a snapshot first; after applying, a \"Restore previous organization\" button appears under Organization.",
	applyAppendLine:
		'This will append {count} categories from the "{name}" preset after your {existing} categories ({total} in total; aborted if over the limit). ',
	applyCreateFoldersLine: "Missing folders will also be created: {folders}. ",
	applyIndexLine: "The index folder will be set to {folder}. ",
	applyConfirmTitleReplace: 'Apply "{name}" preset (replace)',
	applyConfirmTitleAppend: 'Apply "{name}" preset (append)',
	confirmReplace: "Replace categories",
	confirmAppend: "Append categories",
	noticeAppendOverLimit:
		"Appending would make {total} categories, over the limit of {max}. Aborted; nothing was changed.",
	noticePresetReplaced: 'Replaced with the "{name}" preset.',
	noticePresetAppended: 'Appended the "{name}" preset.',
	errCreateFolder: "Failed to create folder {path}: {message}",
	restorePreviousTitle: "Restore previous organization",
	restorePreviousBody:
		"This will restore the {snapshot} categories from before the preset was applied (names, criteria, destinations and colors), replacing the current {current} categories. This cannot be undone.",
	confirmRestore: "Restore categories",
	noticeRestored: "Previous organization restored.",

	sectionCategories: "Categories & destinations",
	categoriesHint:
		"Each row is a category. The letter is the fixed category key — it is written into the note's jev-category field and does not change when you rename the category. The criteria description is fed to JEV as that category's definition; the destination decides which folder the note is sent to. Edit any category by expanding its row.",
	criteriaEmptySnippet: "No criteria yet — judged by category name",
	btnAddCategory: "Add category",
	noticeMaxCategories: "At most {max} categories.",
	newCategoryName: "New category",
	overflowResetAll: "Reset to default categories (incl. folders)",
	overflowResetNames: "Reset names & descriptions only",
	resetCategoriesTitle: "Reset to default categories",
	resetCategoriesBody:
		"All names, short names, criteria, destination folders and colors go back to the initial 6 categories; categories you added or modified will be removed. This cannot be undone.",
	confirmResetCategories: "Reset categories",
	noticeResetCategories: "Reset to default categories.",
	resetNamesTitle: "Reset names & descriptions only",
	resetNamesBody:
		"Only each category's name, short name and criteria go back to the initial text. Your chosen destination folders, tags, order and colors are kept.",
	confirmResetNames: "Reset names & descriptions",
	noticeResetNames: "Category names and descriptions reset.",
	catKeyTooltip:
		"Category key, used as the JEV option key; changing it requires re-judging existing notes.",
	placeholderCategoryName: "Category name",
	ariaCategoryName: "Name of category {key}",
	ariaEnableCategory: "Enable {key} {label}",
	settingCategoryName: "Category name",
	categoryDisabledNote:
		"This category is disabled: the settings below apply once it is enabled.",
	settingTargetFolder: "Target folder",
	targetFolderDesc:
		"Where notes of this category end up. Missing folders are created automatically on the first route.",
	ariaPickFolder: "Choose target folder for {label}",
	settingCriteria: "Criteria description",
	criteriaDesc:
		"Tell JEV what content counts as this category. The more specific, the more accurate.",
	settingShortName: "Status bar short name",
	shortNameDesc:
		"The status bar has limited space; use two or three characters.",
	settingTag: "Tag to write",
	tagDesc:
		"Written into frontmatter tags when routing; leave empty to skip.",
	settingColor: "Color",
	colorDesc: "Dot and probability bar color in the UI.",
	settingOrderAndDelete: "Order & delete",
	orderDeleteDesc:
		"Move up / down reorders the list. Deleting removes only this category's configuration — folders and notes are untouched.",
	tooltipMoveUp: "Move up",
	tooltipMoveDown: "Move down",
	tooltipDelete: "Delete this category",
	noticeMinCategories: "Keep at least 2 categories.",

	sectionAuto: "Auto routing",
	settingMoveOnJudge: "Move files directly after judging",
	moveOnJudgeDesc:
		"Off (recommended) = show a suggestion in the status bar (a notification button on mobile) for one-click accept; on = move the file right away once both gates pass.",
	settingAutoRoute: "Watch new notes and judge automatically",
	autoRouteDesc:
		"When on, notes landing in the index folder are judged automatically a few seconds after you stop editing, then handled by the rule above.",
	autoRouteDescOff:
		"Auto routing is off — the settings below have no effect until it is on. Try the manual commands a few times first.",
	settingWatchScope: "Watch scope",
	watchScopeDesc: "Index folder only; whole vault judges every new note (use with care).",
	optionWatchInbox: "Watch index folder only",
	optionWatchVault: "Watch the whole vault",
	settingIndexFolder: "Index folder (where new notes land)",
	indexFolderDescBefore:
		"JEV watches this folder and suggests destinations. Consider also setting Obsidian's \"Default location for new notes\" here (Settings → ",
	settingFilesLinks: "Files & links",
	indexFolderDescAfter: ").",
	settingDelay: "Wait after editing stops",
	delayDesc: "In seconds (1–60). No judgment fires while you are still typing.",
	settingConfirm: "Confirm before auto routing",
	confirmDesc:
		"When on, every auto route first opens a dialog showing the destination so you can decide whether to move.",
	settingMinChars: "Minimum content length",
	minCharsDesc:
		"Notes shorter than this (after stripping markup) are not judged, avoiding wasted calls on empty notes.",
	settingConfidence: "Confidence threshold",
	confidenceDesc:
		"Lower bound for the chosen option's probability (0.1–0.9). With six categories the probability spreads naturally; around 0.4 works well. Higher is more conservative.",
	settingMargin: "Margin threshold",
	marginDesc:
		"Top pick probability ÷ runner-up probability (1–5×). Below this ratio JEV is torn between two or three categories, so it only marks and does not move.",
	settingLowValue: "Also ask about long-term value",
	lowValueDesc:
		"Additionally asks whether the note is worth keeping; the result is written into the decision block to help you decide on cleanup.",

	sectionDeletionGate: "Deletion safety gate",
	settingDeletion: 'When judged as "should delete"',
	settingDeletionCategory: "Deletion category",
	deletionCategoryDesc:
		'The category that counts as "should delete"; the handling below applies to this category only.',
	deletionCategoryDescNone:
		'No deletion category is chosen (or the chosen one is disabled), so the handling below does nothing. Pick a category first.',
	optionDeletionCategoryNone: "Not set",
	deletionDescMark:
		"Marks notes of this category and does not move them (recommended). The plugin never deletes files.",
	deletionDescMove:
		"Moves notes of this category to its target folder ({folder}). The plugin moves files; it never deletes them.",
	deletionDescIgnore: "Does nothing at all — the note stays where it is.",
	deletionDescNone: "No deletion category — this setting has no effect yet.",
	deleteCategoryTitleFor: "Delete category {key} {label}",
	deleteCategoryLead: "This deletes category {key} {label}:",
	deleteCategoryCriteriaLabel: "Criteria description (sent to the model)",
	deleteCategoryCriteriaEmpty: "(no criteria written)",
	deleteCategoryFolderLine:
		"Target folder: {folder} (the folder itself is not deleted)",
	deleteCategoryRestoreHint:
		'After deleting, you can restore it with "Restore previous organization" under Organization.',
	confirmDeleteCategory: "Delete category",
	noticeCategoryDeleted: "Deleted category {key} {label}.",
	optionDeletionMark: "Mark only, don't move",
	optionDeletionMove: "Move to its folder",
	optionDeletionIgnore: "Do nothing at all",

	sectionBlock: "In-note decision info",
	settingBlockEnabled: "Write decision info",
	blockEnabledDesc:
		"Leaves the decision result in the note so you can later trace why it lives where it does. Only writes data, never touches your prose.",
	settingPlacement: "Insert position",
	settingPlacementDesc:
		"Top: visible the moment the note opens; end: does not interrupt reading.",
	optionTop: "Top of note",
	optionBottom: "End of note",
	settingBlockStyle: "Display style",
	blockStyleDesc: "The collapsed style is the least intrusive in long notes.",
	optionCallout: "Callout card",
	optionDetails: "Collapsible block",
	optionQuote: "Plain quote",
	settingShowProbabilities: "Show full probability distribution",
	showProbabilitiesDesc:
		"Lists every category's probability with progress-bar characters. Off keeps only the conclusion.",
	settingFrontmatter: "Write frontmatter fields",
	frontmatterDesc:
		"Writes jev-category / jev-confidence / jev-model / jev-routed-at, aggregate-able with Dataview.",

	sectionStatusBar: "Status bar",
	settingStatusBar: "Show decision results in the status bar",
	statusBarDesc:
		"Shows only \"JEV\" when ready, and \"short name confidence\" with a result. Click it (or the button in the notification on mobile) to open the full decision details.",
	settingClearMs: "Result display duration",
	clearMsDesc:
		"In seconds; reverts to \"Ready\" afterwards. Enter 0 to keep it visible. Also controls how long the status bar \"Undo\" and \"Accept\" buttons stay.",

	sectionMaintenance: "Cache & reset",
	settingCacheMinutes: "Decision cache duration",
	cacheDesc:
		"In minutes. Unchanged content reuses the last judgment, saving calls.",
	settingClearCache: "Clear decision cache",
	clearCacheDesc:
		"Currently {count} cached entries. Clearing makes every note call JEV again next time; you can undo right after clearing.",
	clearCacheBtn: "Clear cache",
	settingRestoreAll: "Restore all defaults",
	restoreAllDesc:
		"Clears the API Key, every category's criteria, thresholds and cache duration, and clears the decision cache. Hand-written criteria cannot be recovered.",
	restoreAllLineApiKey: "The API Key is cleared and must be obtained and entered again.",
	restoreAllLineCategories:
		"{count} categories (including the criteria you wrote) return to the initial 6 defaults.",
	restoreAllLineSettings:
		"Thresholds, watch scope, cache duration and every other setting return to defaults.",
	restoreAllLineCache: "The decision cache is cleared; undo history is kept.",
	restoreAllLineIrreversible: "This cannot be undone.",
	restoreAllCheckbox: "I understand this clears my API Key and all category criteria",
	restoreAllTitle: "Restore all default settings",
	confirmRestoreAllBtn: "Restore all settings",
	noticeAllRestored: "Default settings restored.",
};

const zh: Record<keyof typeof en, string> = {
	// ---- 通用 ----
	vaultRoot: "库根目录",
	rootParens: "（库根目录）",
	cancel: "取消",
	moreActions: "更多操作",
	expand: "展开",
	collapse: "收起",
	enable: "启用",
	disable: "停用",
	folderMissing: "（不存在）",

	// ---- 命令与菜单 ----
	cmdRouteSuggest: "给当前笔记一个去向建议",
	cmdRouteMove: "判断并直接移动当前笔记",
	cmdJudgeOnly: "只判断当前笔记（不移动）",
	cmdPickNote: "判断一篇笔记…",
	cmdScanInbox: "扫描收件箱并批量处理",
	cmdAcceptLast: "接受上一次建议并移动笔记",
	cmdUndoLast: "撤销上一次分流",
	cmdShowDecision: "查看最近一次判断详情",
	cmdEnableAutoRoute: "开启自动分流",
	cmdDisableAutoRoute: "关闭自动分流",
	notePickerPlaceholder: "选择要判断的笔记…",
	notePickerEmpty: "没有找到匹配的笔记",
	ribbonScan: "JEV：扫描收件箱并处理",
	menuSuggest: "JEV：判断并给出去向建议",
	menuJudgeOnly: "JEV：只判断（不移动）",
	menuMoveTo: "JEV：移动到指定文件夹…",

	// ---- 状态栏 ----
	statusReady: "就绪",
	statusHint: "查看判断详情",
	ariaShowDecision: "查看最近一次判断详情",
	ariaOpenSettings: "打开插件设置",
	statusIdleAutoRoute: "JEV · 自动分流",
	undoLabel: "撤销",
	ariaUndo: "撤销上一次分流",
	acceptLabel: "接受",
	ariaAccept: "接受建议：移动到 {folder}",
	statusAnalyzing: "分析中：{name}",
	statusTooShort: "内容太短，跳过",
	statusMissingKey: "缺少 API Key",
	statusJudgeFailed: "判断失败",
	statusMovedTo: "已移到 {folder}",
	statusMoveCancelled: "已取消移动",
	statusAlreadyAtTarget: "已经在目标文件夹",
	statusMoveFailed: "移动失败",
	statusAutoRouteOn: "自动分流 开",
	statusAutoRouteOff: "自动分流 关",
	statusUndone: "已撤销上一次分流",
	statusUndoFailed: "撤销失败",
	statusScanSuggest: "扫描完成，已给出建议 {count} 条",
	statusScanMoved: "扫描完成 {count} 篇已移动",

	// ---- 通知 ----
	noticeMissingKey: "尚未填写 API Key，暂时无法判断。",
	noticeOpenSettings: "打开设置",
	noticeAutoRouteOn: "自动分流已开启：{folders} 里的新笔记会被自动判断。",
	noticeAutoRouteOnAction: "关闭",
	noticeAutoRouteOff: "自动分流已关闭",
	noticeJudgeFailed: "JEV 判断失败：{message}",
	noticeNoteMissing: "找不到这条笔记（可能已被移动或删除）。",
	noticeRouted: "已分流：{key} {label}（{pct}%）→ {folder}",
	noticeRoutedRenamed: "已分流：{key} {label}（{pct}%）→ {folder}，因同名冲突改名为 {name}",
	noticeRoutedOverwritten: "已分流：{key} {label}（{pct}%）→ {folder}；同名旧笔记已移到回收站",
	noticeMarkedOnly: "已标记但未移动：{reason}",
	noticeMovedTo: "已移动到 {folder}",
	noticeMovedToRenamed: "已移动到 {folder}，因同名冲突改名为 {name}",
	noticeMovedToOverwritten: "已移动到 {folder}；同名旧笔记已移到回收站",
	noticeMoveCancelled: "已取消移动（同名冲突）。",
	noticeDeletionCategoryMissing:
		"未指定删除类分类（或所选分类已停用），删除处置设置当前不会生效。请在 设置 → JEV Inbox Router → 自动分流 里指定。",
	noticeMoveFailed: "移动失败：{message}",
	noticeInboxEmpty:
		"「{folders}」里没有可处理的 Markdown 笔记（只扫描 .md，且正文需超过 {minChars} 字）。",
	noticeInboxEmptyAction: "修改监听范围",
	noticeScanProgress: "JEV 处理中… {index}/{total}\n{path}",
	noticeScanSuggest:
		"扫描完成：共 {total} 篇 · 已给出建议 {suggested} 条 · 跳过 {skipped} · 失败 {failed}",
	noticeScanMoved:
		"扫描完成：共 {total} 篇 · 移动 {moved} · 仅标记 {marked} · 跳过 {skipped} · 失败 {failed}",
	noticeNothingToUndoEmpty: "还没有分流过任何笔记，没有可撤销的记录。",
	noticeNothingToUndoExhausted: "最近 {max} 条分流记录都已撤销。",
	noticeNothingToUndoHint: "插件重启后只保留最近 {max} 次分流记录。",
	noticeUndone: "已撤销：{path} → {previousPath}",
	noticeUndoneKeptEdits: "已移回原位：{path} → {previousPath}（笔记在分流后被编辑过，内容未回滚）",
	noticeUndoFailed: "撤销失败：找不到 {path}（可能已被移动或删除）。",
	noticeUndoRetry: "撤销未能完成：{path}（{reason}）。处理后可再次撤销。",
	noticeUndoRetryMissing: "文件已不存在",
	noticeUndoRetryConflict: "原位置已被同名文件占用",
	noticeUndoRetryError: "文件没能挪回原位",
	noticeNoDecisionYet:
		"还没有判断结果。先打开一篇笔记，再运行「给当前笔记一个去向建议」。",
	noticeOpenCommandPalette: "打开命令面板",
	noticeCacheEmpty: "缓存是空的，没有可清的内容。",
	noticeCacheClearedCount: "已清空 {count} 条判断缓存。",
	noticeCacheRestored: "缓存已恢复。",
	noticeMobileUndoText: "已移动到 {folder}。",
	noticeMobileAcceptText: "建议：把 {name} 移动到 {folder}。",
	noticeMobileUndoLabel: "撤销",
	noticeMobileAcceptLabel: "接受",
	noticeBlockRemoved: "已移除判断块。",
	manualKey: "自定义",
	manualLabel: "手动指定",

	// ---- rules.ts：门槛与状态栏 ----
	gateConfidenceLow: "置信度 {p}% 低于门槛 {threshold}%",
	gateMarginLow: "首选只比次选高 {margin} 倍，低于门槛 {threshold}×",
	statusMoved: "{short} {pct} → {folder}",
	statusUncertain: "{short} {pct} 存疑",
	statusAtTarget: "{short} 已在目标位置",
	suggestAtTarget: "已在 {folder}",
	suggestOk: "建议 {short} {pct} → {target}",
	suggestUncertain: "建议 {short} {pct} 存疑 → {target}",

	// ---- router.ts：拦截原因 ----
	blockedDeletionIgnore: "该笔记被判为「应该删除」，当前设置是不处理",
	blockedDeletionMark:
		"该笔记被判为「应该删除」，已标记但未移动（插件不会删除文件）",
	blockedSuggestionMode: "建议模式：未移动（点状态栏「接受」或用命令移动）",
	blockedMoveCancelled: "同名冲突：移动已取消",

	// ---- note-writer.ts：判断块 ----
	blockTitle: "JEV 分流判断 → {key} {label}",
	detailsSummary: "{title}（{pct}）",
	blockDestination: "**去向**：{key} {label} → {target}",
	notMovedSuffix: "（未移动）",
	blockConfidence:
		"**置信度**：{pct} · 门槛 {threshold} · 领先优势 {margin}",
	blockValue: "**长期价值**：{index}/{total} — {level}",
	blockProbabilities: "**概率分布**：{distribution}",
	blockBlockedReason: "**未自动分流的原因**：{reason}",
	blockRenamedConflict: "**文件名**：因同名冲突已改名为 {name}",
	blockModel: "**判断模型**：{model} · {time}",
	marginFarAbove: "远高于次选",

	// ---- modals.ts ----
	decisionTitle: "JEV 分流判断",
	decisionNoteMissing: "这条判断对应的笔记已不在库中，无法移动。",
	decisionCriteriaLabel: "判据（送给模型的说明）",
	decisionCriteriaEmpty: "（未填写判据，将用分类名判断。）",
	decisionCriteriaCopy: "复制判据",
	decisionCriteriaCopied: "已复制判据。",
	decisionDiagnosticsCopy: "复制诊断信息",
	decisionDiagnosticsCopied: "已复制诊断信息。",
	decisionDiagnostics:
		"模型：{model}\n输入 tokens：{tokens}\n模型自报置信：{conf}\n判断时间：{time}",
	decisionFootTime: "判断时间 {time}",
	decisionValueNote: "仅作参考，不影响是否移动。",
	copyFailed: "复制失败，请手动选中文本。",
	btnStay: "先不动",
	kvConfidence: "置信度",
	kvMargin: "领先优势",
	kvValue: "长期价值",
	confidenceValue: "{value}（门槛 {threshold}）",
	marginValue: "{value}（门槛 {threshold}）",
	valueNotAssessed: "未评估",
	gatePassed: "已过双门槛",
	gateNotPassed: "未达标",
	ctaMoveTo: "移动到 {folder}",
	ctaMoveToRoot: "移动到 库根目录",
	btnOther: "换个去向…",
	menuReroute: "重新判断",
	menuRemoveBlock: "移除判断信息块",
	pickerTitle: "选择去向分类",
	pickerMovingPrefix: "将移动：",
	pickerOriginalTag: "原判",
	pickerCriteriaFallback: "未填写判据，按分类名判断",
	pickerDeletionNotice:
		"被判为「应该删除」的分类：在这里手动选择会直接移动文件，不套用自动分流的删除处置。",
	pickerSearchPlaceholder: "筛选分类…",
	pickerEmptyNone: "还没有任何分类。",
	pickerEmptyDisabled: "{count} 个分类都已停用。",
	pickerOpenSettings: "打开分类设置",
	folderPickerPlaceholder: "输入关键字过滤…",
	conflictTitle: "目标位置已有同名笔记",
	conflictMoveLine: "将把「{note}」移到 {folder}。",
	conflictExistsLine: "目标位置已有同名笔记「{name}」。",
	conflictRenameLine: "选「保留两者」会把这篇新笔记改名为「{renamed}」，原笔记保留。",
	conflictOverwriteLine: "选「覆盖」会把已有的「{name}」移到回收站。",
	conflictCancel: "跳过这篇（保持原位）",
	conflictOverwrite: "覆盖（旧笔记到回收站）",
	conflictRename: "保留两者（新笔记改名）",
	removeBlockTitle: "移除判断信息块",
	removeBlockBody:
		"将从「{name}」移除 JEV 判断信息块？块里的去向、置信度与概率分布会从笔记正文中删除；「撤销上一次分流」无法恢复这块内容。",
	confirmRemoveBlock: "移除判断块",

	// ---- jev-client.ts ----
	truncatedOmitted: "…（此处省略 {count} 字）…",
	errNetwork: "网络请求失败：{text}",
	err401: "API Key 无效或已过期（401）",
	err403: "没有访问权限（403），请检查 Key 所属账号是否已从 waitlist 放行",
	err422: "请求体校验失败（422）：{text}",
	err429: "触发限流（429），稍后重试",
	err529: "TypeSafe 服务过载（529），稍后重试",
	errHttp: "JEV 请求失败（{status}）：{text}",
	errRequestFailed: "JEV 请求失败",
	errJevReturned: "JEV 返回错误：{json}",
	errNoApiKey: "尚未填写 API Key。请到 设置 → JEV Inbox Router → JEV 接口 里填入。",
	errNeedTwoCategories: "至少需要启用 2 个分类才能做单选判断。",
	questionCategory:
		"这条笔记本质上属于哪一类？只根据内容判断归属，不要评价它的文笔，也不要因为写得短就认为它没价值。",
	questionValue: "这条笔记对使用者未来的长期价值有多高？",
	errNoValidCategory: "JEV 没有返回有效的分类结果，请检查分类配置。",
	errUnknownCategory: "JEV 返回了未知分类「{key}」，请检查分类配置是否刚被改动。",

	// ---- settings-tab.ts ----
	settingsIntro:
		"JEV 只做一件事：判断这条笔记属于哪一类，然后把它送到对应的文件夹。它不会改写、扩写、总结你的任何内容。",
	introChecklistAddKey: "还差 API Key：填好并点「测试连接」后就能开始。",
	introChecklistReady: "API Key 已填写。",
	introChecklistAutoOff: "自动分流当前关闭，只会在你手动运行命令时判断。",
	sectionApi: "JEV 接口",
	apiKeyPlaceholder: "apikey_… 或 sk-…",
	apiKeyDescBefore: "TypeSafe 的 key，在 ",
	apiKeyDescAfter: " 获取。以明文存在本插件的 data.json 里，不会上传到别的地方。",
	settingEndpoint: "端点地址",
	endpointDescBefore: "默认 ",
	endpointDescAfter: "。只有走自建代理时才需要改。",
	settingModel: "模型",
	modelDescBefore: "jev-latest 会跟随最新版本；也可以写死版本号，例如 ",
	modelDescAfter: "。",
	settingTestConnection: "测试连接",
	testConnectionDesc:
		"发一条样例笔记给 JEV，确认 Key、端点、分类配置都能正常工作。",
	testConnInlineOk: "上次测试：通过（判为 {key} {label} → {folder}）",
	testConnInlineFail: "上次测试：失败（{message}）",
	btnTest: "测试",
	btnTesting: "测试中…",
	testSampleTitle: "明天的产品评审",
	testSamplePath: "Inbox/明天的产品评审.md",
	testSampleContent:
		"明天上午十点跟张总过 Q3 路线图，要提前把竞品对比那一页补上，另外记得问一下预算什么时候批。",
	testOk: "连接正常：判为 {key} {label}（{pct}%）→ {folder}\n模型 {model}",
	testFewCategories: "提示：启用的分类少于 2 个，实际使用会报错。",
	testFailed: "测试失败：{message}",

	sectionOrganization: "组织方式",
	orgHint:
		"内置几套主流知识管理理论的分类方案，也可以之后在「分类与去向」里逐条改成自己的目录习惯。点选一套预设，再点下面的「应用」才会生效。",
	presetMeta: "{count} 个分类 · → {folder}",
	settingApplyMode: "应用方式",
	applyModeDesc:
		"替换（推荐）会用预设覆盖现有分类（应用前自动存快照，可一键还原）；追加则保留现有分类，把预设排在后面。",
	optionReplace: "替换现有分类",
	optionAppend: "追加为新分类",
	ariaCreateFolders: "同时创建预设的文件夹",
	applyCreateFoldersDesc: "开启后，应用预设时会一并创建缺失的文件夹。",
	presetDetailsView: "查看分类",
	presetDetailsHide: "收起分类",
	applyBarName: "应用预设",
	applyBarDescWithPreset: "将应用：{name}。应用前会弹窗列出会改动的内容。",
	applyBarDescPick: "先在上面点选一套预设。",
	btnApplyPreset: "应用选中的预设",
	btnRestorePrevious: "还原上一次组织方式",
	restorePreviousNoneHint: "暂时没有可还原的快照（应用预设或删除分类后才有）。",
	applyReplaceLead: "将用「{name}」预设替换现有的 {count} 个分类：",
	applyReplaceLine2:
		"你现有的 {count} 个分类会先存为快照；应用后「组织方式」里会出现「还原上一次组织方式」按钮，可一键还原。",
	applyAppendLine:
		"将把「{name}」预设的 {count} 个分类追加到现有 {existing} 个分类之后（共 {total} 个，超过上限会中止）。",
	applyCreateFoldersLine: "并创建缺失的文件夹：{folders}。",
	applyIndexLine: "index 目录会设为 {folder}。",
	applyConfirmTitleReplace: "应用「{name}」预设（替换）",
	applyConfirmTitleAppend: "应用「{name}」预设（追加）",
	confirmReplace: "替换分类",
	confirmAppend: "追加分类",
	noticeAppendOverLimit:
		"追加后共 {total} 个分类，超过上限 {max}，已中止，未改动任何数据。",
	noticePresetReplaced: "已替换为「{name}」预设。",
	noticePresetAppended: "已追加为「{name}」预设。",
	errCreateFolder: "创建文件夹 {path} 失败：{message}",
	restorePreviousTitle: "还原上一次组织方式",
	restorePreviousBody:
		"将把分类恢复为应用预设前的 {snapshot} 个分类（名称、判据、去向与配色都会还原），当前的 {current} 个分类会被替换。此操作不可撤销。",
	confirmRestore: "还原分类",
	noticeRestored: "已还原上一次组织方式。",

	sectionCategories: "分类与去向",
	categoriesHint:
		"每一行是一个分类。开头的字母是分类的固定标识（key），会写进笔记的 jev-category 字段，改名不会改变它。判据描述是喂给 JEV 的说明，写得越具体，判断越准；去向决定这条笔记被送到哪个文件夹。展开任意一行即可编辑。",
	criteriaEmptySnippet: "未填写判据，将按分类名判断",
	btnAddCategory: "新增分类",
	noticeMaxCategories: "最多 {max} 个分类。",
	newCategoryName: "新分类",
	overflowResetAll: "重置为默认分类（含文件夹）",
	overflowResetNames: "只重置名称与描述",
	resetCategoriesTitle: "重置为默认分类",
	resetCategoriesBody:
		"所有分类的名称、短名、判据描述、目标文件夹与配色都会恢复成初始的 6 个分类；你新增或改过的分类会被移除。此操作不可撤销。",
	confirmResetCategories: "重置分类",
	noticeResetCategories: "已重置为默认分类。",
	resetNamesTitle: "只重置名称与描述",
	resetNamesBody:
		"只会把每个分类的名称、短名和判据描述恢复成初始文案。你已选好的目标文件夹、标签、顺序与配色都会保留。",
	confirmResetNames: "重置名称与描述",
	noticeResetNames: "已重置分类名称与描述。",
	catKeyTooltip: "分类标识，作为 JEV 的选项 key；改动后需要重新判断已有的笔记",
	placeholderCategoryName: "分类名",
	ariaCategoryName: "分类 {key} 的名称",
	ariaEnableCategory: "启用 {key} {label}",
	settingCategoryName: "分类名称",
	categoryDisabledNote: "此分类已停用：启用后，下列设置才会参与判断。",
	settingTargetFolder: "目标文件夹",
	targetFolderDesc: "这条笔记最终被送到哪里。文件夹不存在时会在首次分流时自动创建。",
	ariaPickFolder: "选择 {label} 的目标文件夹",
	settingCriteria: "判据描述",
	criteriaDesc: "告诉 JEV 什么内容算这一类。写得越具体越准。",
	settingShortName: "状态栏短名",
	shortNameDesc: "状态栏空间有限，用两三个字概括。",
	settingTag: "写入标签",
	tagDesc: "分流时写进 frontmatter 的 tags，留空则不写。",
	settingColor: "配色",
	colorDesc: "界面上的小圆点和概率条颜色。",
	settingOrderAndDelete: "排序与删除",
	orderDeleteDesc:
		"上移 / 下移调整顺序；删除只移除这个分类的配置，不影响文件夹与笔记。",
	tooltipMoveUp: "上移",
	tooltipMoveDown: "下移",
	tooltipDelete: "删除该分类",
	noticeMinCategories: "至少保留 2 个分类。",

	sectionAuto: "自动分流",
	settingMoveOnJudge: "判断后直接移动文件",
	moveOnJudgeDesc:
		"关闭（推荐）= 判断后在状态栏给建议（移动端为通知里的按钮），由你一键接受；开启 = 判断达标后直接移动文件，无需确认。",
	settingAutoRoute: "监听新笔记并自动判断",
	autoRouteDesc:
		"开启后，落在 index 目录里的笔记在停止编辑若干秒后会被自动判断，再按上一项决定给建议还是直接移动。",
	autoRouteDescOff: "自动分流已关闭，以下设置暂不生效。建议先用手动命令试几次再打开。",
	settingWatchScope: "监听范围",
	watchScopeDesc: "只处理 index 目录；「整个库」会判断每篇新笔记（慎用）。",
	optionWatchInbox: "只监听 index 目录",
	optionWatchVault: "监听整个库",
	settingIndexFolder: "index 目录（新建笔记的落点）",
	indexFolderDescBefore:
		"JEV 监听这个目录，判断后给出建议去向。建议把 Obsidian 的「新笔记默认位置」也设到这里（设置 → ",
	settingFilesLinks: "文件与链接",
	indexFolderDescAfter: "）。",
	settingDelay: "停止编辑后等待",
	delayDesc: "单位秒（1–60）。你还在打字时不会触发判断。",
	settingConfirm: "自动分流前确认",
	confirmDesc: "打开后，每次自动分流都会先弹窗让你看一眼去向，再决定是否移动。",
	settingMinChars: "最短内容长度",
	minCharsDesc: "去掉标记符号后不足这么多字符就不判断，避免为空白笔记浪费调用。",
	settingConfidence: "置信度门槛",
	confidenceDesc:
		"被选中选项的概率下限（0.1–0.9）。六个分类做单选时概率天然分散，0.4 左右比较合适；调高会更保守。",
	settingMargin: "领先优势门槛",
	marginDesc:
		"首选概率 ÷ 次选概率（1–5×）。低于这个倍数说明 JEV 在两三类之间摇摆，此时只标记不移动。",
	settingLowValue: "同时询问长期价值",
	lowValueDesc:
		"额外问一句这条笔记值不值得留，结果写在判断块里，帮助你决定要不要清理。",

	sectionDeletionGate: "删除类安全闸",
	settingDeletion: "被判为「应该删除」时",
	settingDeletionCategory: "删除类分类",
	deletionCategoryDesc: "哪个分类算「应该删除」；下面的处置只对这个分类生效。",
	deletionCategoryDescNone:
		"还没有指定删除类分类（或所选分类已停用），下面的删除处置不会生效。请先指定一个分类。",
	optionDeletionCategoryNone: "未指定",
	deletionDescMark: "只在该分类上做标记，不移动文件（推荐）。插件不会删除文件。",
	deletionDescMove: "会把该分类的笔记移到它的目标文件夹（{folder}）。插件只移动文件，不会删除文件。",
	deletionDescIgnore: "不做任何处理，笔记留在原处。",
	deletionDescNone: "删除类分类未指定，此项暂不生效。",
	deleteCategoryTitleFor: "删除分类 {key} {label}",
	deleteCategoryLead: "将删除分类 {key} {label}：",
	deleteCategoryCriteriaLabel: "判据描述（送给模型的说明）",
	deleteCategoryCriteriaEmpty: "（未填写判据）",
	deleteCategoryFolderLine: "目标文件夹：{folder}（文件夹本身不受影响）",
	deleteCategoryRestoreHint: "删除后可在「组织方式」里用「还原上一次组织方式」恢复。",
	confirmDeleteCategory: "删除分类",
	noticeCategoryDeleted: "已删除分类 {key} {label}。",
	optionDeletionMark: "只标记，不移动",
	optionDeletionMove: "移动到该分类的文件夹",
	optionDeletionIgnore: "完全不处理",

	sectionBlock: "笔记内的判断信息",
	settingBlockEnabled: "写入判断信息",
	blockEnabledDesc:
		"在笔记里留一段判断结果，方便日后回溯「它为什么在这里」。只写数据，不改动你的正文。",
	settingPlacement: "插入位置",
	settingPlacementDesc: "正文开头：打开笔记第一眼就能看到；正文末尾：不打断阅读。",
	optionTop: "正文开头",
	optionBottom: "正文末尾",
	settingBlockStyle: "显示样式",
	blockStyleDesc: "折叠样式在长笔记里最不挡视线。",
	optionCallout: "Callout 卡片",
	optionDetails: "可折叠块",
	optionQuote: "普通引用",
	settingShowProbabilities: "显示完整概率分布",
	showProbabilitiesDesc:
		"把每个分类的概率都列出来，含进度条字符。关掉则只留结论。",
	settingFrontmatter: "写入 frontmatter 字段",
	frontmatterDesc:
		"写入 jev-category / jev-confidence / jev-model / jev-routed-at，可用 Dataview 聚合。",

	sectionStatusBar: "状态栏",
	settingStatusBar: "在状态栏显示判断结果",
	statusBarDesc:
		"就绪时只显示「JEV」，有结果时显示「分类短名 置信度」。点一下（移动端为通知里的按钮）可以打开完整判断信息。",
	settingClearMs: "结果保留时长",
	clearMsDesc:
		"单位秒，到点后收成「就绪」。填 0 表示一直显示。同时决定状态栏「撤销」「接受」按钮保留多久。",

	sectionMaintenance: "缓存与重置",
	settingCacheMinutes: "判断结果缓存时长",
	cacheDesc: "单位分钟。内容没变就直接复用上一次的判断，省调用。",
	settingClearCache: "清空判断缓存",
	clearCacheDesc:
		"当前缓存 {count} 条。清空后所有笔记下次都要重新判断，会多消耗调用；清空后可在提示里撤销。",
	clearCacheBtn: "清空缓存",
	settingRestoreAll: "恢复全部默认设置",
	restoreAllDesc:
		"会清空 API Key、全部分类的判据描述、门槛与缓存时长，并清空判断缓存。你手写的判据无法找回。",
	restoreAllLineApiKey: "API Key 会被清空，需要重新获取并填写。",
	restoreAllLineCategories: "{count} 个分类（含你手写的判据描述）会恢复为初始的 6 个默认分类。",
	restoreAllLineSettings: "门槛、监听范围、缓存时长等设置全部回到默认值。",
	restoreAllLineCache: "判断缓存会被清空；撤销历史保留。",
	restoreAllLineIrreversible: "此操作不可撤销。",
	restoreAllCheckbox: "我明白这会清空 API Key 和全部分类判据",
	restoreAllTitle: "恢复全部默认设置",
	confirmRestoreAllBtn: "恢复全部设置",
	noticeAllRestored: "已恢复默认设置。",
};

const localeMap: Record<string, Partial<typeof en>> = {
	en,
	zh,
	"zh-cn": zh,
};

/** 取当前语言文案；支持 {name} 形式的变量插值。 */
export function t(
	key: keyof typeof en,
	vars?: Record<string, string | number>
): string {
	const loc = moment.locale();
	const dict = localeMap[loc] ?? localeMap[loc.split("-")[0]] ?? en;
	let s: string = dict[key] ?? en[key];
	if (vars) {
		for (const [k, v] of Object.entries(vars)) {
			s = s.split("{" + k + "}").join(String(v));
		}
	}
	return s;
}

/** 当前 UI 是否为中文（供数据层在模块加载时选择 zh/en 快照） */
export function uiIsZh(): boolean {
	const loc = moment.locale();
	return loc === "zh" || loc.startsWith("zh-");
}
