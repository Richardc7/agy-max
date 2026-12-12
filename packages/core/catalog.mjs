// Bumped when the public plugin API changes: plugin sources moved out of the core in API 2.
export const CORE_API_VERSION = 3;
// API 3 added the module-bus slots, services and host hooks; plugins written for API 2 still load unchanged.
export const MIN_PLUGIN_API_VERSION = 2;
export const pluginApiSupported = api => Number.isInteger(api) && api >= MIN_PLUGIN_API_VERSION && api <= CORE_API_VERSION;

export const MODULE_CATALOG = Object.freeze([
  Object.freeze({
    id: 'telemetry',
    order: 10,
    // Core API 3 no longer carries the telemetry UI; older telemetry builds relied on it.
    minVersion: '2.2.0',
    defaultInstalled: true,
    category: 'core-pack',
    displayName: Object.freeze({ 'zh-CN': '统计与额度', 'zh-TW': '統計與額度', en: 'Telemetry & Quota' }),
    description: Object.freeze({
      'zh-CN': '上下文圆环、首字延迟 TTFT、纯流式 tok/s 速度码表、单账号剩余额度、53 周用量看板、卡住提示、低额度提醒与自动压缩阈值。',
      'zh-TW': '上下文圓環、首字延遲 TTFT、純流式 tok/s 速度碼表、單帳號剩餘額度、53 週用量看板、卡住提示、低額度提醒與自動壓縮閾值。',
      en: 'Context ring, TTFT, pure decode tok/s dial, single-account quota countdowns, 53-week usage dashboard, stall hint, low-quota alerts, and auto-compact threshold.'
    }),
    settingsKeys: Object.freeze([
      'overviewRange', 'contextRing', 'speedStats', 'tokenUnit', 'currency',
      'composerIndicatorTone', 'composerIndicatorCompact', 'composerQuota', 'composerQuotaWindow',
      'composerCachePill', 'cacheKeepAlive', 'cacheKeepAliveMinQuotaPercent', 'cacheKeepAliveMinTokens', 'cacheKeepAliveMaxPings', 'cacheKeepAliveMaxSessions', 'cacheHotCompactMinTokens', 'cacheHotCompactMaxSessions',
      'imageCompact', 'imageCompactMaxEdge', 'imageCompactDedupRead', 'payloadWarnMb', 'autoCompactTokens',
      'progress', 'overviewQuota', 'subagentTelemetry', 'timing', 'toolDetails',
      'stallHintMinutes', 'lowQuotaAlertPercent', 'errorExplain'
    ])
  }),
  Object.freeze({
    id: 'chat-flow',
    order: 20,
    defaultInstalled: true,
    category: 'core-pack',
    displayName: Object.freeze({ 'zh-CN': '对话交互增强', 'zh-TW': '對話互動增強', en: 'Chat Flow Enhancements' }),
    description: Object.freeze({
      'zh-CN': '灵活移动会话所属项目、/btw 侧边子对话树、原位消息编辑、行内图片胶囊、分支会话、复制 Markdown、/goal 目标栏、代码块折叠与行内 Diff。',
      'zh-TW': '靈活移動會話所屬專案、/btw 側邊子對話樹、原位訊息編輯、行內圖片膠囊、分支會話、複製 Markdown、/goal 目標欄、程式碼塊摺疊與行內 Diff。',
      en: 'Flexible project move, nested /btw side-chat tree, in-place message editing, inline image chips, branching, Markdown copy, /goal bar, code folding, and inline diff.'
    }),
    settingsKeys: Object.freeze([
      'compact', 'keepTurnOutline', 'keepOverviewOpen', 'pinOverview', 'responseBranch',
      'conversationMove', 'btwSubtree',
      'copySessionMarkdown', 'messageEdit', 'inlineImages', 'goalBar', 'prefixLock',
      'stageUpdates', 'efficientIO', 'pragmaticCoding', 'effortSlider',
      'effortMemory', 'codeBlockFold', 'railHoverOutline', 'inlineStepDiff',
      'omniViewer', 'linkTarget', 'quickContextMenu', 'contextLimit',
      'longPasteMode', 'longPasteThreshold', 'docCompact', 'docCompactInlineChars', 'hdImagePaste',
      'queueReorder', 'chatModeBeta', 'homeStudio'
    ])
  }),
  Object.freeze({
    id: 'workspace-nav',
    order: 30,
    defaultInstalled: true,
    category: 'core-pack',
    displayName: Object.freeze({ 'zh-CN': '工作区与会话导航', 'zh-TW': '工作區與會話導覽', en: 'Workspace & Navigation' }),
    description: Object.freeze({
      'zh-CN': '右侧辅助侧栏文件树、输入框 Git 状态胶囊、历史会话全文搜索、项目置顶、优先事项铃铛与「诊断」页签（会话找回、MCP 开关、升级守护）。',
      'zh-TW': '右側輔助側欄檔案樹、輸入框 Git 狀態膠囊、歷史會話全文搜尋、專案置頂、優先事項鈴鐺與「診斷」頁籤（會話找回、MCP 開關、升級守護）。',
      en: 'Side-panel File Tree, composer Git pill, full-text session search, project pinning, active-sessions bell, and a Diagnostics tab (conversation recovery, MCP switches, update guard).'
    }),
    settingsKeys: Object.freeze([
      'auxFileTree', 'gitStatusPill', 'fileContextMenu', 'externalEditor',
      'sessionSearch', 'sessionSearchShortcut', 'sidebarProjectPin', 'sidebarDrawerCards',
      'sidebarProjectLimit', 'sidebarFocusBell', 'priorityWindow',
      'priorityMaxItems', 'priorityVisibleRows', 'taskbarBadge', 'upgradeGuard'
    ])
  }),
  Object.freeze({
    id: 'i18n',
    order: 40,
    defaultInstalled: true,
    category: 'core-pack',
    displayName: Object.freeze({ 'zh-CN': '多语言与市场汉化', 'zh-TW': '多語言與市場漢化', en: 'Localization & Marketplace i18n' }),
    description: Object.freeze({
      'zh-CN': '客户端常用原生菜单简繁粤英日韩本地化、Swarm 面板汉化与插件市场英文描述自动翻译。',
      'zh-TW': '客戶端常用原生選單簡繁粵英日韓本地化、Swarm 面板漢化與外掛市場英文描述自動翻譯。',
      en: 'Multilingual UI localization, Swarm board translation, and automatic Marketplace catalog translation.'
    }),
    settingsKeys: Object.freeze(['language', 'marketplaceTranslate'])
  }),
  Object.freeze({
    id: 'memory-guard',
    order: 45,
    defaultInstalled: true,
    category: 'core-pack',
    displayName: Object.freeze({ 'zh-CN': '内存加速与守护', 'zh-TW': '記憶體加速與守護', en: 'Memory Booster & Guard' }),
    description: Object.freeze({
      'zh-CN': '输入框下方内存胶囊、无主孤儿进程安全清理、闲置数据库 WAL 归并、省电降帧与专属内存优化面板。',
      'zh-TW': '輸入框下方記憶體膠囊、無主孤兒行程安全清理、閒置資料庫 WAL 歸併、省電降幀與專屬記憶體最佳化面板。',
      en: 'Under-composer memory pill, safe orphan-process reaper, idle SQLite WAL checkpointing, eco animation mode, and dedicated Memory panel.'
    }),
    settingsKeys: Object.freeze([
      'memoryOrb', 'memoryOrbUnit', 'memoryEcoCss', 'memoryAutoCleanConsole'
    ])
  }),
  Object.freeze({
    id: 'optics',
    order: 50,
    defaultInstalled: false,
    category: 'optional-pack',
    displayName: Object.freeze({ 'zh-CN': '主题', 'zh-TW': '主題', en: 'Themes' }),
    description: Object.freeze({
      'zh-CN': '4 款精选深浅双模高定主题与自定义高清壁纸引擎，支持智能图片取色并一键换装全局毛玻璃外观。',
      'zh-TW': '4 款精選深淺雙模高定主題與自訂高清壁紙引擎，支援智慧圖片取色並一鍵換裝全域毛玻璃外觀。',
      en: 'Curated light/dark adaptive themes and custom HD wallpaper engine with automatic palette extraction.'
    }),
    settingsKeys: Object.freeze([
      'userBubbleTint', 'userBubblePreset', 'userBubbleColor',
      'themePalette', 'wallpaperOpacity', 'wallpaperBlur', 'wallpaperSwatch', 'wallpaperFit', 'wallpaperPosY',
      'lightThemePreset', 'accentTone', 'cornerStyle',
      'codeFont', 'codeLigatures', 'fontSmoothing', 'ambientIntensity', 'sidebarCompact',
      'sidebarNavFold', 'sidebarTitleMarquee', 'composerRestyle', 'placeholderStyle', 'logoInk',
      'motionLevel', 'targetFps', 'contextStyle', 'smoothCaret',
      'scrollBottomMotion', 'streamInk', 'convAura', 'prismRim', 'composerBeamGlow',
      'homeRipple', 'mascotMode'
    ])
  }),
  Object.freeze({
    id: 'live-burn',
    order: 55,
    defaultInstalled: false,
    category: 'optional-pack',
    displayName: Object.freeze({ 'zh-CN': '更牛逼的消耗量', 'zh-TW': '更牛逼的消耗量', en: 'Live Burn Meter' }),
    description: Object.freeze({
      'zh-CN': '概览 3 张核心卡片实时吐字跳动与微小数高亮，支持单笔精确结算赛博暴击粒子与同主机后台会话亚秒同步。',
      'zh-TW': '概覽 3 張核心卡片即時吐字跳動與微小數高亮，支援單筆精確結算賽博暴擊粒子與同主機背景會話亞秒同步。',
      en: 'Real-time streaming burn counters with micro-decimal digits on the 3 Overview cards, settled cyber crit particles, and sub-second background session sync.'
    }),
    settingsKeys: Object.freeze(['liveBurnEnabled', 'liveBurnMode', 'liveBurnMicroDecimals', 'liveBurnBackgroundSync'])
  }),
  Object.freeze({
    id: 'pet-bot',
    order: 58,
    defaultInstalled: false,
    category: 'optional-pack',
    displayName: Object.freeze({ 'zh-CN': '桌面宠物', 'zh-TW': '桌面寵物', en: 'Desktop Pet' }),
    description: Object.freeze({
      'zh-CN': '常驻桌面的像素小狗，支持随时对话、查看已连接窗口的任务进度并及时提醒。',
      'zh-TW': '常駐桌面的像素小狗，支援隨時對話、查看已連線視窗的任務進度並及時提醒。',
      en: 'A pixel puppy on your desktop for quick chat, tracking connected windows, and timely task alerts.'
    }),
    // Defines its own settings (PLUGIN_SETTINGS in its settings.mjs).
    settingsKeys: Object.freeze([])
  }),
  Object.freeze({
    id: 'proxy',
    order: 70,
    defaultInstalled: false,
    category: 'optional-pack',
    displayName: Object.freeze({ 'zh-CN': '免 TUN 独立代理', 'zh-TW': '免 TUN 獨立代理', en: 'Standalone Proxy (No-TUN)' }),
    description: Object.freeze({
      'zh-CN': 'Antigravity 2.39+ 在 macOS/Windows 已自动读取系统代理；仅需单独指定代理、使用 Linux/旧版，或用连通性探测与 HTTP/1.1 防 EOF 断连时安装。',
      'zh-TW': 'Antigravity 2.39+ 在 macOS/Windows 已自動讀取系統代理；僅需單獨指定代理、使用 Linux/舊版，或用連通性探測與 HTTP/1.1 防 EOF 斷連時安裝。',
      en: 'Antigravity 2.39+ reads the macOS/Windows system proxy automatically. Install only for a per-app proxy, Linux/older versions, connectivity checks, or HTTP/1.1 anti-EOF fallback.'
    }),
    settingsKeys: Object.freeze(['proxyEnabled', 'proxyUrl', 'proxyBypass', 'proxyForceHttp1'])
  }),
  Object.freeze({
    id: 'ssh-remote',
    order: 80,
    defaultInstalled: false,
    category: 'optional-pack',
    displayName: Object.freeze({ 'zh-CN': '顶栏服务器标签页', 'zh-TW': '頂欄伺服器分頁', en: 'Top-Bar SSH Server Tabs' }),
    description: Object.freeze({
      'zh-CN': '在顶栏展示本机与多台 SSH 服务器标签页，同坐标无感秒切原生窗口、关闭标签后台续跑，并支持粘贴 SSH 命令快速连接。',
      'zh-TW': '在頂欄展示本機與多台 SSH 伺服器分頁，同座標無感秒切原生視窗、關閉分頁背景續跑，並支援貼上 SSH 命令快速連線。',
      en: 'Top-bar tabs for local and native SSH windows with same-bounds switching, background continuation on close, and SSH paste.'
    }),
    settingsKeys: Object.freeze(['sshServerTabs', 'sshCommandPaste'])
  }),
  Object.freeze({
    id: 'agy-fast',
    order: 90,
    defaultInstalled: false,
    category: 'optional-pack',
    displayName: Object.freeze({ 'zh-CN': 'agy-fast 托管版', 'zh-TW': 'agy-fast 託管版', en: 'Managed agy-fast' }),
    description: Object.freeze({
      'zh-CN': '由 Max 代为安装和更新 agy-fast 加速工具。你自己安装的 agy-fast 和个人规则不受影响，卸载只撤掉托管的副本。',
      'zh-TW': '由 Max 代為安裝和更新 agy-fast 加速工具。你自己安裝的 agy-fast 和個人規則不受影響，解除安裝只撤掉託管的副本。',
      en: 'Max installs and updates the agy-fast accelerator for you. Your own agy-fast install and local rules stay untouched; uninstalling removes only the managed copy.'
    }),
    settingsKeys: Object.freeze(['agyFast'])
  })
]);

export const MODULE_BY_ID = new Map(MODULE_CATALOG.map(entry => [entry.id, entry]));
export const ALL_MODULE_IDS = Object.freeze(MODULE_CATALOG.map(entry => entry.id));
export const DEFAULT_MODULE_IDS = Object.freeze(MODULE_CATALOG.filter(entry => entry.defaultInstalled).map(entry => entry.id));
export const OPTIONAL_MODULE_IDS = Object.freeze(MODULE_CATALOG.filter(entry => !entry.defaultInstalled).map(entry => entry.id));

// Checks module.json of an installed copy against this core: the plugin API generation and the optional core version range.
export function pluginCompatibilityError(manifest, coreVersion) {
  if (!manifest || typeof manifest !== 'object') return '插件缺少 module.json';
  if (manifest.coreApi > CORE_API_VERSION) return `插件需要核心接口 ${manifest.coreApi}，当前核心只支持到 ${CORE_API_VERSION}，请先更新 Antigravity Max`;
  if (!pluginApiSupported(manifest.coreApi)) {
    return `插件为旧版接口（${manifest.coreApi ?? 1}），需要更新到适配 Max 核心接口 ${CORE_API_VERSION} 的版本`;
  }
  const minVersion = MODULE_BY_ID.get(manifest.id)?.minVersion;
  if (minVersion && !coreRangeSatisfied(`>=${minVersion}`, manifest.version)) return `插件 ${manifest.id} ${manifest.version || ''} 过旧，当前核心需要 ${minVersion} 或更新的版本`;
  if (!coreRangeSatisfied(manifest.coreRange, coreVersion)) return `插件要求核心版本 ${manifest.coreRange}，当前核心为 ${coreVersion}，请先更新 Antigravity Max`;
  return '';
}

export function isKnownModuleId(id) {
  return typeof id === 'string' && MODULE_BY_ID.has(id);
}

// coreRange in module.json uses the minimal form `>=X.Y.Z` (or an exact `X.Y.Z`), compared against the core version.
export function coreRangeSatisfied(range, coreVersion) {
  if (range === undefined || range === null || range === '') return true;
  const parse = v => {
    const m = String(v || '').trim().match(/^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/);
    return m ? m.slice(1, 4).map(Number) : null;
  };
  const m = String(range).trim().match(/^(>=)?\s*(\S+)$/);
  const want = m ? parse(m[2]) : null;
  const have = parse(coreVersion);
  if (!want || !have) return false;
  const cmp = have[0] - want[0] || have[1] - want[1] || have[2] - want[2];
  return m[1] ? cmp >= 0 : cmp === 0;
}

const sameSetting = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

// `defaults` are the core DEFAULT_SETTINGS; v1.4.x stored settings as full objects, so any optics key that
// differs from its default means optics was in use.
export function detectLegacyUsedOptionalModules(rawSettings = {}, { hasSavedAccounts = false, hasSavedSsh = false, defaults = null } = {}) {
  const detected = new Set();
  const s = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  const usedOptics = (
    (s.themePalette && s.themePalette !== 'native') ||
    (s.motionLevel && s.motionLevel !== 'off') ||
    s.userBubbleTint === true ||
    (s.mascotMode && s.mascotMode !== 'off') ||
    s.composerRestyle === true ||
    s.sidebarCompact === true ||
    s.sidebarNavFold === true ||
    s.streamInk === true ||
    s.convAura === true ||
    s.prismRim === true ||
    s.homeRipple === true ||
    s.smoothCaret === true ||
    s.contextStyle === 'vial' ||
    (s.accentTone && s.accentTone !== 'follow') ||
    (s.codeFont && s.codeFont !== 'default') ||
    s.codeLigatures === true ||
    Boolean(defaults && MODULE_BY_ID.get('optics').settingsKeys.some(key => key in s && key in defaults && !sameSetting(s[key], defaults[key])))
  );
  if (usedOptics) detected.add('optics');
  if (s.proxyEnabled === true || (typeof s.proxyUrl === 'string' && s.proxyUrl.trim() !== '')) detected.add('proxy');
  if (hasSavedSsh) detected.add('ssh-remote');
  return [...detected];
}
