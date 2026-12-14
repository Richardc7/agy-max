export const REPO_SLUG = 'wangbingnan136/agy-max';
export const REPO_URL = `https://github.com/${REPO_SLUG}`;
export const RELEASES_URL = `${REPO_URL}/releases`;
export const ISSUES_URL = `${REPO_URL}/issues`;
export const INSTALL_GUIDE_URL = `${REPO_URL}/blob/main/docs/INSTALL_AGENT.md`;
export const PRISM_DOC_URL = `${REPO_URL}/blob/main/docs/PRISM_COMPATIBILITY.md`;
export const NOTICE_URL = `${REPO_URL}/blob/main/lib/vendor/NOTICE.txt`;
export const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;

export const SCREENSHOT_ASSETS = [
  { id: 'usage-overview', file: 'usage-overview.png' },
  { id: 'server-manager', file: 'server-manager.png' },
  { id: 'skill-sync', file: 'skill-sync.png' },
  { id: 'add-server', file: 'add-server.png' },
  { id: 'remote-tree', file: 'remote-tree.png' },
  { id: 'remote-preview', file: 'remote-preview.png' },
  { id: 'module-settings', file: 'module-settings.png' },
  { id: 'theme-gallery', file: 'theme-gallery.png' },
  { id: 'reply-suggestions', file: 'reply-suggestions.png' }
];

export const SITE_CONTENT = {
  zh: {
    lang: 'zh-CN',
    title: 'Antigravity Max — Antigravity 2.0 满血原生全能工作台',
    description:
      'Antigravity 2.0 满血原生全能工作台增强插件：1 个核心 + 9 个模块，默认内置 agy-fast 加速引擎、原生辅助侧栏文件结构与原地编辑、1:1 Codex PowerSlider、双环额度水波浮窗与本地 53 周用量看板；顶栏 SSH 标签和内存优化默认安装，高定与自定义壁纸主题按需安装。',
    brand: 'Antigravity Max',
    altLangLabel: 'EN',
    altLangHref: '../',
    nav: [
      { label: '实拍预览', href: '#screenshots' },
      { label: '核心能力', href: '#capabilities' },
      { label: '按需模块', href: '#modules' },
      { label: '快速安装', href: '#install' },
      { label: '更新日志', href: '#changelog' }
    ],
    themeToggleLabel: '切换浅色或深色主题',
    installNavCta: '安装',
    hero: {
      badge: '已适配 Antigravity 2.35.1 – 2.40.0',
      badgeNote: '零侵入本地插件',
      titleLine1: 'Antigravity 2.0 满血原生工作台',
      titleLine2: '装上即全能',
      lead: "v1.6.0 升级至 Plugin API 4（核心彻底插件无关，全部 11 款插件自动换装 v3.0.0），新增内置顶栏「手机连接」页签，并将「设置」升级为在线「插件市场」。",
      primaryCta: '复制一句话，让 Agent 自动装好',
      primaryCtaCopied: '已复制安装指令，直接发给 Agent',
      secondaryLink: '查看命令行与 ZIP 安装',
      metaLicense: 'MIT 开源',
      metaPlatform: 'macOS 主力实测 | 含 Win / Linux / WSL2 兼容脚本',
      tabs: [
        { id: 'workbench', label: '工作台与文件树' },
        { id: 'telemetry', label: '用量看板与缓存' },
        { id: 'optics', label: '高定主题试色' }
      ]
    },
    demo: {
      windowTitle: 'Antigravity Max — agy-max',
      searchHint: '⌘⌥F 搜索会话',
      bellLabel: '运行中 2',
      sidebarPriorityTitle: '优先事项',
      sidebarPriorityItems: [
        { title: '修复冷启动路由与侧栏挂载', meta: '运行中', active: true, badge: 'live' },
        { title: 'prod-gpu-01 训练日志排查', meta: 'SSH', active: false, badge: 'ssh' }
      ],
      sidebarFoldersTitle: '工作区与文件夹',
      sidebarFolders: [
        { name: 'agy-max', count: '6', active: true },
        { name: 'gpu-cluster-scripts', count: 'SSH', active: false },
        { name: '归档会话管理', count: '14', active: false }
      ],
      goalLabel: '/goal 目标进行中',
      goalText: '在右侧原生侧栏支持 UTF-8 文件原地编辑与保存冲突校验',
      goalStepsDone: '3 / 4',
      chatUserPrompt: '在文件结构预览里加一个原地编辑模式，保存前先比对修改时间防覆盖。',
      chatThought: '已定位 aux-file-tree.js 并检查 mtime 冲突保护路径',
      chatReply: '已为右侧「文件结构」预览接入原地编辑与原子落盘：按 ⌘S 会先核对磁盘修改时间，若已被其他程序改动会先弹窗确认。',
      diffFiles: '2 个文件已变更',
      composerPlaceholder: '继续对话，或输入 /goal、/code-review、/compact...',
      gitBranch: 'main',
      contextModeLabel: '切换圆环 / 水波试管',
      contextRingName: '圆环',
      contextVialName: '水波试管',
      contextUsed: '68%',
      contextDetail: '缓存复用 97.4%',
      speedValue: '148 tok/s',
      sidePanelTabs: ['概览', '文件结构'],
      fileTreeTitle: '文件结构',
      editBtn: '原地编辑',
      saveBtn: '保存 ⌘S',
      savedToast: '已比对修改时间并原子保存',
      editorHint: 'UTF-8 文本可直接改写，>192 KB 自动只读',
      telemetryStats: [
        { label: '本周请求', value: '312', sub: '含 SSH 远端会话' },
        { label: '缓存命中率', value: '97.4%', sub: '排除冷启动与压缩误报' },
        { label: '平均速度', value: '148 tok/s', sub: '首字延迟 1.8s' },
        { label: '短间隔掉缓存', value: '2 次', sub: '已自动标红可定位' }
      ],
      heatmapTitle: '53 周本地会话热力图',
      heatmapSub: '纯本地 SQLite 只读解析，不上传任何对话内容',
      anomalyTitle: '缓存异常追踪',
      anomalyRow: '14:22:08  |  agy-max  |  间隔 42s 缓存跌至 11%  |  疑似系统提示词变动',
      opticsTitle: '点击实时预览 Antigravity Max 内置的 4 套高定主题（客户端内更支持上传高清图片生成主题）',
      opticsSub: '以下为插件内置的真实高定配色方案。在「设置」页装上「主题」模块后一键生效，也可直接上传本地 PNG / JPG / WebP 高清照片自动吸色生成毛玻璃主题。',
      palettes: [
        { id: 'everforest', name: '苍松雾林 Everforest', desc: '山岚松针柔绿与温润宣纸底色，白天久看不累', mode: '浅色 / 深色' },
        { id: 'aurora', name: '极光琉璃 Aurora', desc: '深海冷曜侧栏配北极冷翠与极光紫漫射天光', mode: '深浅双模' },
        { id: 'vesper', name: '黑金暮影 Vesper', desc: '拉丝黑曜碳纤底色配香槟流金高光质感', mode: '深浅双模' },
        { id: 'kanagawa', name: '神奈川浪 Kanagawa', desc: '浮世绘群青暗海、樱珊瑚漫射光与柔和和纸墨色', mode: '深浅双模' }
      ],
      gaugeToggleTitle: '上下文指示器形态',
      presetTitle: '自定义壁纸能力',
      presets: ['2K WebP 本地离线存储', '智能画面光影吸色', '壁纸显影度滑杆', '背景柔焦度调节']
    },
    screenshots: {
      heading: "v1.4.7 界面实拍",
      subheading: "使用 Antigravity 2.38 的界面组件，在隔离预览中渲染 v1.4.7 发布代码并截图，主机、文件和用量为演示数据。点击图片可放大。",
      zoomHint: "点击放大",
      closeLabel: "关闭预览",
      items: [
        { id: "usage-overview", tab: "用量概览", title: "用量概览", caption: "在同一页查看请求次数、Token、参考费用，再切到请求与错误流水或模型单价。" },
        { id: "server-manager", tab: "服务器管理", title: "服务器管理", caption: "在本机顶栏查看 GPU、可用内存、磁盘和最近对话，再决定连接哪台服务器。" },
        { id: "skill-sync", tab: "选择要同步的 Skill", title: "选择要同步的 Skill", caption: "按内容区分缺少、相同和不同。一键选中远端缺少的 Skill，确认后开始同步。" },
        { id: "add-server", tab: "新增 SSH 服务器", title: "新增 SSH 服务器", caption: "填写地址、端口和用户，选择登录方式。需要经过跳板机时可在同一张表单里指定。" },
        { id: "remote-tree", tab: "浏览远端文件", title: "浏览远端文件", caption: "在 SSH 窗口的文件结构中展开项目目录。已展开的目录在面板可见时自动刷新。" },
        { id: "remote-preview", tab: "预览远端源码", title: "预览远端源码", caption: "点文件即可预览，工具栏支持编辑、附加到对话和下载。" },
        { id: "module-settings", tab: "模块设置", title: "模块设置", caption: "六个模块默认启用。点模块卡片查看设置，主题和独立代理可以另外安装。" },
        { id: "theme-gallery", tab: "主题图库", title: "主题图库", caption: "可选原生外观、四款深浅主题或自定义壁纸。超宽屏默认显示整张照片。" },
        {"id": "reply-suggestions", "tab": "对话后续建议", "title": "对话后续建议", "caption": "点一下建议会把文字放进草稿。其余建议继续显示，可以编辑后再发送。"}
      ]
    },
    capabilities: {
      heading: '为重度工程流重做每一处高频细节',
      subheading: '从减少 Agent 工具往返，到原生文件树原地编辑与跨机 SSH 协作，每一项都能直接在日常开发中省下实打实的时间。',
      cards: [
        {
          id: 'fast',
          title: '默认内置 agy-fast 极速引擎',
          desc: '装好即自动部署并发批量搜索、大纲提取、多文件原子修改与启动快照，大幅压缩工具往返轮次；不需要时可在设置页一键关闭，保留自定义规则。'
        },
        {
          id: 'filetree',
          title: '原生辅助侧栏「文件结构」与原地编辑',
          desc: '直接融入客户端右侧原生侧栏，支持实时过滤、代码 / 图片 / Notebook 预览与 ⌘S 原地编辑保存；右键可直达 Cursor / VS Code / Windsurf / Zed / Kiro 指定行列。'
        },
        {
          id: 'codex',
          title: '全套类 Codex 旗舰工作流',
          desc: '毫秒级本地 + SSH 会话全文搜索（⌘+⌥+F）、运行中会话铃铛与「优先事项」、拖拽会话跨项目移动或拖入输入框插入 @ 引用、长文本粘贴收成可编辑胶囊、1:1 Codex PowerSlider、/btw 子对话树与 /goal 悬浮目标栏。'
        },
        {
          id: 'prism',
          title: '高定双模主题与自定义高清壁纸（可选模块）',
          desc: '装上「主题」模块即可切换极光琉璃、黑金暮影、神奈川浪、苍松雾林 4 套高定主题，或直接上传任意高清照片自动提取画面光影主色、调节显影度与毛玻璃柔焦；两段式推理滑杆记忆、长代码折叠与行内 Diff 默认就有。'
        },
        {
          id: 'telemetry',
          title: '双环额度、缓存保温与 53 周本地看板',
          desc: '模型旁内联 5h / 周双环额度与水波浮窗，纯本地只读解析 SQLite 与 JSONL，追踪缓存复用率、近 14 次请求速度折线与 CHECKPOINT 压缩用量，支持中文「万/亿」与人民币显示。缓存窗口按每个模型的实际命中记录估算，可选在到期前为空闲会话自动保温；数据库被占用时用量不清零、不倒退。'
        },
        {
          id: 'ssh-proxy',
          title: '顶栏 SSH 服务器栏与内存守护',
          desc: '窗口最上方的服务器栏在本机和各台 SSH 服务器之间切换，关闭标签后远端服务继续运行；服务器连不上 Google 时借本机网络，缺 Node.js 时自动装好并同步 Max。内存球显示各进程的实际占用，点一下回收各窗口中不再使用的对象，清理确认无主的残留进程。'
        }
      ],
      visuals: {
        fastBefore: '常规串行工具调用',
        fastAfter: '内置 agy-fast 并发批处理',
        fastSwitch: '设置页可随时一键开关',
        fileTreeSave: 'mtime 冲突保护',
        codexSearch: '找到 18 条匹配轮次  |  12ms',
        codexBell: '2 个任务运行中',
        codexGoal: '/goal 悬浮胶囊支持暂停续跑',
        telemetryRate: '缓存复用率',
        telemetryAlert: '短间隔掉缓存已标红',
        sshInput: 'ssh -p 2222 root@gpu-01 MyPass',
        sshParsed: '自动提取 root@gpu-01:2222',
        sshDropped: '密码只用一次，不保存',
        proxyTag: '内存球一键清理',
        keyringTag: '远端借本机网络'
      }
    },
    modules: {
      heading: '按需模块：装你要的功能',
      subheading: '1 个轻量核心 + 9 个可热插拔模块。默认安装 6 个，另有 3 个可在「Antigravity Max -> 设置」页一键安装或卸载；没装的模块不加载、不占内存，也不显示多余设置。',
      defaultTitle: '默认安装',
      defaultBadge: '默认',
      optionalTitle: '按需安装',
      optionalBadge: '可选',
      points: ['GitHub Release 下载并做 SHA-256 校验', '断网自动改用内置离线副本', '卸载可保留配置或连同钥匙串凭据彻底清除', '从 v1.4.x 升级自动保留在用模块', 'agy-<模块名> 本地开发目录优先挂载']
    },
    credits: {
      heading: '开源透明，站在社区巨人的肩膀上',
      subheading: '零侵入挂载、MIT 开源、所有统计均在本地完成；清晰致谢每一份上游灵感与集成套件。',
      pillars: [
        {
          title: '为什么做成原生插件，而不是重造套壳？',
          body: '紧跟 Antigravity 2.35.1+ 官方原生能力和更新节奏，不用在「官方新特性」和「顺手的工作流」之间二选一。安装过程不改写客户端安装包，随时可一键还原或保留设置卸载。'
        },
        {
          title: '本地优先，敏感能力按需安装',
          body: '会话遥测、全文检索与文件编辑全部在本机完成，不向任何第三方服务器上传聊天内容。主题是可选模块，不装就不加载；凭据由操作系统原生钥匙串托管，卸载时可连同钥匙串里的凭据一起清除。'
        }
      ],
      tableTitle: '开源来源与致谢',
      upstreams: [
        {
          name: 'WhiteBr1ck/agy-powertools',
          url: 'https://github.com/WhiteBr1ck/agy-powertools',
          role: '核心底座衍生（MIT）',
          desc: '本机 CDP 挂载、SQLite/JSONL 遥测与 53 周看板、多语言底座、会话分支、系统凭据库多账号与免 TUN 代理。安装 agy-max 可无损自动迁移旧版设置。'
        },
        {
          name: 'RMvdesi/obsidian-prism',
          url: 'https://github.com/RMvdesi/obsidian-prism',
          role: '光学与交互规格借鉴（净室重实现）',
          desc: '四套深浅光学配色理念、场景预设、水波试管上下文指示器、推理档位滑杆、长代码折叠、行内 Diff 与工作台交互灵感。'
        },
        {
          name: 'INK-Q/agy-fast',
          url: 'https://github.com/INK-Q/agy-fast',
          role: '默认内置加速套件（MIT）',
          desc: '内置打包 batch_search、apply_edits、quick_outline、read_slices、run_checks 与 SessionStart 启动快照，可在设置页随时一键关闭。'
        },
        {
          name: 'imhanjie/agy-theme-pure',
          url: 'https://github.com/imhanjie/agy-theme-pure',
          role: '原生质感与细节借鉴（MIT）',
          desc: '系统右键菜单汉化、Codex 与 Claude Code 双模配色与字体平滑、上下文分项占用、12 秒冷启动自动重开与原生设置入口。'
        },
        {
          name: 'baocode-dev/baocode',
          url: 'https://github.com/baocode-dev/baocode',
          role: '对话交互设计借鉴（独立实现）',
          desc: '/btw 侧边对话子会话树、输入框行内图片胶囊（带编号、悬停预览）等多处对话交互设计。'
        }
      ],
      communityNote: '同时感谢 LINUX DO 社区在日常开发工具折腾与开源交流中提供的启发。',
      noticeLink: '查看第三方许可声明 (NOTICE.txt)'
    },
    install: {
      heading: '10 秒安装，无感接管旧配置',
      subheading: '优先复用本机 Node.js >= 22.13 或客户端自带 agy-node，无需 npm install 与管理员权限。',
      agentBadge: '最推荐',
      agentTitle: '方式一：一句话发给 Agent 全自动安装',
      agentDesc: '复制下面这段提示词，直接发给 Antigravity（或 Claude Code / Codex），它会自动阅读安装规范、静默完成安装并保留你的所有聊天记录与设置：',
      agentPrompt:
        '请帮我安装 Antigravity Max（https://github.com/wangbingnan136/agy-max）：先阅读仓库内的 docs/INSTALL_AGENT.md，按统一安装脚本静默安装，保留现有聊天记录与配置，不要强关当前窗口，装完核对版本并提醒我重启即可。',
      copyBtn: '复制提示词',
      copiedBtn: '已复制',
      cliTitle: '方式二：命令行与 Release ZIP 安装',
      cliDesc: '从 GitHub Releases 下载最新 ZIP 解压（或克隆仓库），在项目根目录运行对应脚本；覆盖安装会保留已有设置，应用内支持 SHA-256 校验更新与失败自动回滚。从 v1.4.4 或更早版本升级时，请直接覆盖安装一次。',
      platforms: [
        {
          name: 'macOS',
          status: '主力实测',
          statusTone: 'tested',
          cmd: 'sh ./install.sh',
          note: '装好后直接从原版 Antigravity 打开即可，不再额外生成启动器图标。'
        },
        {
          name: 'Windows PowerShell',
          status: '含兼容脚本（待更多实测）',
          statusTone: 'community',
          cmd: 'powershell -NoProfile -ExecutionPolicy Bypass -File .\\install.ps1',
          note: '含 Windows + WSL2（NAT / Mirrored）桥接兼容代码，欢迎反馈体验。'
        },
        {
          name: 'Linux / WSL2',
          status: '含兼容脚本（待更多实测）',
          statusTone: 'community',
          cmd: 'sh ./install.sh',
          note: '卸载可运行 sh ./uninstall.sh，加 --keep-settings 保留个人偏好。'
        }
      ],
      copyCmdLabel: '复制命令',
      links: [
        { label: '前往 GitHub Releases 下载 ZIP', href: RELEASES_URL },
        { label: 'v1.6.1 完整发布说明', href: `${REPO_URL}/blob/main/docs/releases/v1.6.1.md#中文` },
        { label: '阅读 Agent 安装规范', href: INSTALL_GUIDE_URL },
        { label: '查看 Prism 兼容说明', href: PRISM_DOC_URL }
      ]
    },
    changelog: {
      heading: '更新日志',
      subheading: '坚定紧跟官方每一次发版第一时间同步适配，每次发布均附带 SHA-256 校验与全量单元测试。',
      allReleasesLabel: '在 GitHub 查看全部版本',
      entries: [
        {
          version: 'v1.6.1',
          tag: '最新',
          title: '配额刷新、插件下载与对话稳定性修复',
          highlights: [
            '减少空闲时的账号写入与配额请求；统计插件在 v1.6.0 上也能显示实时 5 小时额度，同时保留周额度。',
            '插件目录与下载使用核心代理设置，市场不再重新安装已退役的代理插件。',
            '独立显示 /btw 侧聊和子代理，并改进手机连接中的已完成子代理展示。'
          ]
        },
        {
          version: 'v1.6.0',
          tag: '',
          title: '核心彻底插件无关（API 4）、内置手机连接与在线插件市场',
          highlights: [
            '插件接口升至 API 4：核心移除全部外部插件清单、默认设置和界面代码，后续新增或更新插件只需改动 agy-max-plugins；升级重开后已装插件自动切换为 v3.0.0 签名包，旧版核心的 API 2/3 兼容包照常保留。',
            '内置顶栏「手机连接」核心模块（感谢 @ZhuAndiliba 在 PR #149 的贡献）：无需额外安装即可在顶栏开启配对管理会话与文件，并加固并发锁、工作区绑定与全套 CodeQL 静态安全检查。',
            '原「设置」升级为在线「插件市场」：顶部统一工作栏支持在线搜索、目录刷新与一键安装，左侧紧凑目录配右侧实时设置与预览，并修复离线合集被旧线上缓存遮挡的问题。'
          ]
        },
        {
          version: 'v1.5.3',
          tag: '',
          title: '统计插件接管自己的界面，插件接口 3',
          highlights: [
            '概览看板、额度与价格页、统计设置、输入框下方的上下文/缓存/速度/额度/卡住提示，以及缓存保温、自动压缩、报错解释等行为都从核心搬进统计插件；界面和功能保持不变，已在真实窗口逐项截图核对。',
            '插件接口升到 3 并兼容 2：新增对话面板插槽、按名字提供的服务和宿主事件钩子；插件目录可为不同核心接口各列一版，核心自动挑能运行的最新版。',
            'v1.4.5 至 v1.5.2 可在应用内直接升级，重开后统计插件在后台自动换成 2.2.0；仍在用 v1.5.2 时统计 2.0.0 照常可装。'
          ]
        },
        {
          version: 'v1.5.2',
          tag: '',
          title: '核心与插件拆仓，新增「桌面宠物」插件',
          highlights: [
            '核心更新包从 13.15 MB 降到 3.39 MB：插件改由 agy-max-plugins 单独签名发布，安装前校验签名、摘要和接口版本，只提示适配当前核心的版本；新装可一键安装推荐组合，断网可导入离线包。',
            '每个插件版本装进自己的目录，加载失败自动回退；卸载先停后删，清理失败标为「待清理」并可重试；彻底清除保留其他插件仍在用的数据，保存设置时不再丢掉核心不认识的设置项。',
            '新增可选插件「桌面宠物」：像素小狗可随时对话、关注已连接窗口的任务进度并在免打扰时段之外提醒，记忆和笔记留在自己的工作区。',
            'v1.4.5 至 v1.5.1 可在应用内直接升级，已装插件在后台自动换成新版；agy-fast 托管版独立成插件，SSH 远端会收到本机已装插件的签名包。'
          ]
        },
        {
          version: 'v1.5.1',
          tag: '',
          title: '适配 Antigravity 最新版 2.40.0，新增「更牛逼的消耗量」模块',
          highlights: [
            '适配 Antigravity 2.40.0：2.40 把本机窗口从 https 换成了 http，1.5.0 认不出窗口、插件无法启动（#140）；本版同时识别 http 与 https 本机窗口，Omni 内置预览也一并适配。已用 2.39.0 与 2.40.0 官方安装包逐项对比原生组件绑定和插件用到的 102 个界面标识，2.40 上一个没少。',
            '新增可选模块「更牛逼的消耗量」：概览 3 张核心卡片实时滚动 Token、费用与请求数，流式估算、单笔精确结算、后台会话与子智能体亚秒入账，附结算粒子与 COMBO 连击动效（#137，感谢 @ZhuAndiliba）。',
            '编辑或回滚后，会话统计、导出、会话恢复与全文搜索只保留当前分支，并行工具结果不会被误删；Gemini 4 Neon 按 512K 计算上下文并新增 512K 自动压缩档；SSH 远端优先使用带 node:sqlite 的 Node，缺失时提示安装 Node.js 22.13+。',
            '冷启动无感重开检测窗口放宽到 30 秒并修复 macOS 找不到宿主进程（#138）；安装与更新锁改为原子发布、超时过期并可从崩溃中恢复，异常退出不再卡住下一次更新。'
          ]
        },
        {
          version: 'v1.5.0',
          tag: '',
          title: '2.39+ 零重载冷启动、SSH 分项热更新与远端看板缓存加速',
          highlights: [
            '消除 Antigravity 2.39+ 启动后的二次整页重载：插件重开与 Windows 桌面/开始菜单/任务栏 .lnk 快捷方式双击冷启动均在首个窗口加载 /main.js 前完成浏览器级 CDP 内存解封（#127）；Windows 快捷方式保留原图标并写回 AppUserModelID 避免任务栏出现双图标，卸载完整还原。',
            '顶栏 SSH 标签与升级卡片区分「Max 可升级」与「服务可升级」，仅远端 Max 落后时可免重启远端服务一键热更新，支持手动检查远端版本并在 GitHub 不可达时回退直推本机安装包。',
            'SSH 远端看板 RPC 新增 ifStamp 指纹短路缓存、按主机独立缓存、gzip 压缩传输与额度观测去重（#133，感谢 @ZhuAndiliba），显著降低高延迟服务器打开看板的等待时间与带宽占用。',
            '内存一键加速消除打开闲置 WAL 带来的自增开销并覆盖全目标 GC（#135）；概览 53 周热力图支持无延迟即时悬浮读数（#128）；诊断页 MCP 开关改为只重启单个服务（3~7 秒，#130）并保留停用的 MCP。'
          ]
        },
        {
          version: 'v1.4.10',
          tag: '',
          title: '卡住提示、诊断页、低额度提醒与 Windows WSL 连接',
          highlights: [
            '任务运行中长时间没有新步骤时输入框下方亮起提示并可复制诊断；Max 新增「诊断」页签：会话找回、MCP 状态（每个服务可直接启用或停用）与客户端升级守护。',
            '新增低额度提醒、概览「按项目花费」、报错中文解释和默认关闭的自动压缩阈值（上下文达到设定长度后在回复结束时自动执行原生 /compact）；修复 2.39 上插件提示全部不弹出。',
            'Windows 自动列出本机 WSL 发行版并按需配置不常驻的 SSH 通道（#122）；Skill 同步改为后台运行并显示实时进度；macOS 不再生成多余的 Max 启动器图标，后台进程随客户端退出。',
            '回复建议按钮点后保留并插入到光标处（#121）、浅色侧栏跟随原生主题（#120）、概览首屏秒开（#124）、窄窗口设置抽屉不再挡住窗口按钮（#123）；内置 agy-fast 升级到 v0.3.5 并保留你停用的 MCP。'
          ]
        },
        {
          version: 'v1.4.9',
          tag: '',
          title: 'Antigravity 2.39.0 额度与面板深度兼容、校准加固及持续同步承诺',
          highlights: [
            '找回 Antigravity 2.39.0 消失的实时额度：完整对接迁移至 core.cloudCodeService 的布尔签名额度接口，概览顶部额度条、输入框额度环、Studio 额度页与周限额美金推算全部恢复实时同步，并向下兼容 2.35.1 至 2.38.0。',
            '同步适配 2.39.0 右侧栏 sidePanelV2.conversationPanes 状态树、pruneTabs 关标签动作与 /compact 斜杠命令数组返回格式；补齐 native-client 构建哈希热替换，覆盖升级无需重启客户端即可原地生效。',
            '额度环精准匹配所属模型池并消除重复刷新估算漂移，Orchestrator 执行步归入 Hydrogen 池，独立列出 Flash Low 单价；修复新建会话附加 PPT 丢失图片与本地路径（#116）及 Windows / Linux 主题窗口标题栏按钮着色（#119），精简下线意图预测与自定义 AI 服务商并全面加固 SSH / Colab 安全。',
            '坚定持续跟进官方更新：只要 Antigravity 官方发版调整内部服务或打包结构，我们都会第一时间拆包核验并同步推出适配更新，保障你的日常开发工作流始终稳定在线。'
          ]
        },
        {
          version: 'v1.4.8',
          tag: '',
          title: 'Antigravity 2.39 兼容、Colab 云端工作区与 Carbon 额度校准',
          highlights: [
            '兼容 Antigravity 2.39.0 外层 IIFE 闭包打包：在内存中无损解封 /main.js 并同步适配附件粘贴与深浅色主题联动，窗口先于调试端口打开时自动执行单次无缓存重载挂载。',
            '修复降级面板每 3 秒被历史残留的 update-state.json 刷回「更新失败，请稍后重试。」的问题；结束态 10 分钟自动归零，手动覆盖安装自动清理旧状态，在线检查与下载更新统一走插件与系统代理。',
            '新增由 Google Drive 持久化的 Colab 云端 GPU 主机：挂载云端硬盘保存工作目录、独立 Python 环境、对话与登录态，默认手动关机并带刷盘保护，显示算力余额且可选空闲 30 分钟自动停机。',
            '独立识别 Carbon 与 Argon 等额度池，按观测消耗校准单模型周额度估算并计入安全审查开销；内存守护精简为输入框下方胶囊（左键清理、右键详情），换上彩虹 A 字拱门新图标与 macOS 启动器专属图标。'
          ]
        },
        {
          version: 'v1.4.7',
          tag: '',
          title: "远端文件与 Skill、可排序的对话队列和照片主题",
          highlights: [
            "在本机顶栏点「服务器管理」查看各机的 GPU、内存、磁盘和最近对话。「+ SSH 服务器」支持地址、端口、登录方式和跳板机。连接时显示当前步骤，失败可查看原因并重试。升级服务器时窗口照常可用，升级后不再丢失登录。",
            "SSH 窗口的文件树可浏览、搜索、编辑和保存。右键下载文件或将目录保存为 ZIP，传输可取消。服务器标签右键可同步本机 Skill，先对比和校验，再替换选中的同名副本。",
            "拖动待发消息即可改顺序，临时重试也保持顺序。点击回答下方的后续建议会填入草稿，可先编辑再发送。长粘贴在 /goal 中保留为引用，会话右键移动菜单也已修复。新建的项目在首次对话前就会出现在侧栏。",
            "设置改为模块卡片和配套抽屉。「主题」提供四套深浅配色，也可从照片取色。默认完整显示壁纸，选「铺满屏幕」可调上下裁切位置。透明主题下终端打开后收起加载指示。",
            "概览合并请求、错误、额度和价格。周额度显示已校准组的美元估算，并标明上轮参考。SSH 主机分别记账。内存球清理已连接窗口的可回收对象，低于 30 MiB 的变化显示为正常波动。",
            "下线多账号切换以及思考与活动翻译，覆盖升级保留本机账号记录，输入框意图预测仍可使用。v1.4.5 和 v1.4.6 可一键更新，v1.4.4 及更早版本请用 ZIP 覆盖安装。"
          ]
        },
        {
          version: 'v1.4.6',
          tag: '',
          title: '内存守护、SSH 服务器栏与按模型估算的缓存窗口',
          highlights: [
            '新增默认模块「内存加速与守护」：可拖动的内存球显示各进程的实际占用，点一下清理闲置会话缓存、残留进程和闲置数据库的 WAL 文件，不打断正在运行的任务；语言服务膨胀时可在全部空闲后重启。',
            '新增默认模块「顶栏服务器标签页」，取代原来的「SSH 远端工程」：在窗口最上方切换本机和各台服务器的原生远端窗口。远端连不上 Google 时可借本机网络，使用时需保持本机在线；支持的 Linux 主机可安装用户专用 Node.js 并同步 Max。旧服务缺少所需环境时可能重启一次，请先保存任务。',
            '缓存窗口按每个模型的实际命中记录估算，自动保温可守护多个空闲会话，保温与趁热压缩的会话数分别设上限。剩余额度阈值默认 15%，可设为 0；保温暂停不再等于缓存已冷。',
            '新增韩语界面，系统右键菜单和斜杠命令说明跟随界面语言；原生设置侧栏新增 Max 入口；「界面与光学」新增 Codex 与 Claude Code 配色。长文本胶囊发送前后都能编辑，1 至 32 MiB 的纯文本粘贴保存为本地文件引用。',
            '移除「额度耗尽自动切换账号」，手动切号不受影响。',
            'v1.4.5 可以在应用内更新；v1.4.4 或更早版本请用 ZIP 覆盖安装，不要先卸载。'
          ]
        },
        {
          version: 'v1.4.5',
          tag: '',
          title: '文档与原图粘贴、设置分类和升级兼容性',
          highlights: [
            'Windows 资源管理器可正常打开和定位文件；侧聊可将分隔标记之后的问答发送回主对话。侧栏支持移出项目，数据库被占用时可重试。目标编辑器更新了布局和键盘焦点。',
            '设置页新增分类导航与搜索，侧栏支持抽屉卡片，并增加日语界面。',
            '支持文档索引、长文本卡片和可选的高清原图粘贴。CSV 与 TSV 保留完整单元格，超出正文预算时使用原件索引或原生附件。',
            '修复 Node 22.13 用量漏计、供应商密钥管理和卸载失败后的重试，补全个人偏好的导出与恢复。',
            '从 v1.4.4 或更早版本升级到 v1.4.5，请从 Releases 下载 ZIP，解压后直接覆盖安装一次。旧更新器无法校验新版文档组件。'
          ]
        },
        {
          version: 'v1.4.4',
          tag: '',
          title: '隐式缓存热度胶囊、自动保温与「第 1 页」前缀锁',
          highlights: [
            '输入框下方新增 5 分钟隐式缓存倒计时胶囊；开启自动保温后，前台空闲的长对话每 4 分 15 秒后台无痕续命一次，用完次数仍未回来时趁热自动 /compact，命中率或额度过低自动熔断。',
            '焊死「第 1 页」系统提示词前缀，/goal 清单、行内图片与中途切换的开关一律挂到消息末尾，前缀缓存不再中途作废；新增「上下文与缓存」设置页，三个阈值可直接填写。',
            '/btw 侧边对话支持归档、恢复与永久删除；分叉会话与侧边对话不再重复计入父对话用量；修复冷启动登录后请求改写（压缩上限、阶段播报等）悄悄失效的问题。'
          ]
        },
        {
          version: 'v1.4.3',
          tag: '',
          title: 'AI 思考翻译与意图预测、Codex PowerSlider、双环额度水波浮窗与长文本转附件',
          highlights: [
            '此版本曾加入思考和步骤翻译（后续已移除），以及输入框意图预测（后续也已移除）。',
            '1:1 复刻 Codex 两段式弹簧 PowerSlider 推理档位弹层与极光粒子动效；模型旁新增 5h / 周限额单环与内外双环指示器及水波纹额度浮窗；长文本粘贴超阈值自动转为会话私有 pasted-N.txt 附件。',
            '把侧栏会话拖进输入框即可插入原生 @ 引用，并修复开启「重塑输入框卡片」后的语音按钮与录音高亮（感谢 @andrew05060414）；新增近期速度折线图、中文「万/亿」与人民币换算、CHECKPOINT 压缩计费及原生 update_steps 进度解析。',
            '新增窄窗口固定右侧概览、设置页搜索与重置二次确认、GitHub 更新限流 Atom 兜底、内置代理隧道与启动器 postUpdateMode；修复分屏与 /btw 未读残留、SSH :line:col 链接，并全面加固模块异常隔离、钥匙串清理与 SSH 远端边界。'
          ]
        },
        {
          version: 'v1.4.2',
          tag: '',
          title: '按需模块化、侧栏拖动移动会话、/btw 子对话树与「版本更新」页',
          highlights: [
            '拆成 1 个核心 + 8 个可热插拔模块：默认装 4 个常用模块，界面与光学、多账号、代理、SSH 远端工程在「Antigravity Max -> 模块」页按需安装（SHA-256 校验、断网用离线包、卸载可保留或清除数据）。从 v1.4.x 升级会保留你在用的模块。',
            '把会话拖到其他项目即可移动；/btw 侧边提问收在主对话下方并可折叠；调推理档位时原生模型列表不再闪烁。',
            '设置里的「全部」页换成「版本更新」，可一键自动更新并阅读发布说明；速度改为只算生成阶段的 tok/s，数据库被占用时用量不再清零或倒退。',
            'SSH 远端执行边界更安全、远端输出更干净，macOS 钥匙串完整保存大凭据，内置 agy-fast 升级到 v0.3.2。从 v1.4.1 及更早版本升级需手动重装一次，之后恢复应用内更新。'
          ]
        },
        {
          version: 'v1.4.1',
          tag: '',
          title: 'SSH 连接与传文件更稳、图片右键菜单修复、下线本地壁纸',
          highlights: [
            'SSH 握手被中途断开时自动重试一次（命令尚未执行，不会重复运行）；持续失败会提示是网络或网关问题，不再误报为密钥错误。',
            '服务器没有 sftp 子系统时，传文件自动改用旧版 scp 协议；一键免密改为给每台服务器单独生成密钥，并启用 IdentitiesOnly 防止认证次数被用光。',
            '修复 [Image #N] 图片芯片吞掉右键、图片右键菜单弹不出来的问题。',
            '下线几乎看不见、还会挤压聊天布局的本地壁纸功能，旧设置中的壁纸项自动忽略。升级后需完全退出并重新打开 Antigravity。'
          ]
        },
        {
          version: 'v1.4.0',
          tag: '',
          title: '单窗口 SSH 远程项目、行内图片引用芯片、插件市场动态翻译与 Win11 深度兼容',
          highlights: [
            '在「创建项目 -> 远程 -> + Add Resource」新增 SSH 服务器入口，单窗口免远端二次授权管理 Linux 服务器，打通内置 MCP、不断流后台长任务、远端看图/Notebook、项目级 Skill/插件筛选、远程文件树与 Git Diff、跨机互传及内置终端。',
            '新增 [Image #N] 行内图片引用芯片与高清灯箱，以及长用户消息气泡「展开 / 收起」切换，阅读与发图更顺手。',
            '插件市场与详情页支持动态中文翻译与本地缓存，随语言设置即时切换。',
            '全面加固 Windows 11 凭据库、SSH 路径解析、回环免代理直连与安装竞态重试，并同步最新上游 Prism 与工作台体验修复。'
          ]
        },
        {
          version: 'v1.3.0',
          tag: '',
          title: '文件树原地编辑、Kiro / 系统编辑器兜底与 /goal 暂停续跑',
          highlights: [
            '右侧原生「文件结构」支持原地编辑 UTF-8 代码与文本文件，⌘S / Ctrl+S 保存前自动比对修改时间防覆盖，采用临时文件原子替换并保留 CRLF 换行。',
            '首选外部编辑器新增 Kiro 与「系统文本编辑器」兜底，未装任何 IDE 时自动用系统自带编辑器打开文件、文件管理器打开目录。',
            '重构 /goal 悬浮目标胶囊与行内验收清单，中止或流异常时自动暂停，点「继续」自动派发续跑回合。',
            '修复新建会话的辅助侧栏文件树挂载，兼容 plugin:// 侧车页面宿主。'
          ]
        },
        {
          version: 'v1.2.0',
          tag: '',
          title: '全面适配 Antigravity 2.35.1+ 与原生辅助侧栏「文件结构」',
          highlights: [
            '深度适配新版客户端侧栏置顶、路由过渡时序与 Helper 包路径，根治新版冷启动白屏与 React #311。',
            '右侧原生辅助侧栏集成「文件结构」标签页，支持实时过滤、代码 / 图片 / .ipynb 预览以及未绑定工作区时挂载文件夹。',
            '侧栏「优先事项」支持时间窗持久化，新增类 Codex 已归档会话批量还原与删除管理器。',
            '/compact 后即时投影上下文占用，超 12 个会话库启用增量 SQLite 缓存并加固回环代理与多账号防护。'
          ]
        },
        {
          version: 'v1.1.0',
          tag: '',
          title: '默认内置 agy-fast 加速引擎与完整开源致谢公示',
          highlights: [
            '随安装包内置 INK-Q/agy-fast，安装后自动部署启用，并在设置页提供一键开关且保留自定义 *.local.md 规则。',
            '在双语文档、NOTICE.txt 与应用内「关于」页完善开源来源与第三方许可致谢。'
          ]
        },
        {
          version: 'v1.0.0',
          tag: '',
          title: 'Antigravity Max 独立品牌首发',
          highlights: [
            '确立全能工作台路线，支持一键无损接管旧版 agy-powertools 配置、目标记录与系统凭据库多账号。',
            '整合输入框下置 Git 与遥测状态条、⌘+⌥+F 全文会话搜索、Prism 光学主题、水波试管、SSH 命令粘贴解析与免 TUN 独立代理。'
          ]
        }
      ]
    },
    footer: {
      license: 'MIT 开源协议',
      links: [
        { label: 'GitHub', href: REPO_URL },
        { label: 'Releases', href: RELEASES_URL },
        { label: '反馈问题', href: ISSUES_URL },
        { label: '第三方声明', href: NOTICE_URL },
        { label: 'English', href: '../' }
      ]
    }
  },

  en: {
    lang: 'en',
    title: 'Antigravity Max — All-in-One Native Workbench for Antigravity 2.0',
    description:
      'Flagship native workbench plugin for Antigravity 2.0: 1 core + 9 modules with the built-in agy-fast accelerator, native Side Panel File Tree with inline editing, 1:1 Codex PowerSlider, dual-ring wavy quota, and a local 53-week dashboard; native SSH tabs and memory tools ship by default. Curated & custom HD wallpaper themes and the no-TUN proxy install on demand.',
    brand: 'Antigravity Max',
    altLangLabel: '中文',
    altLangHref: './zh/',
    nav: [
      { label: 'Screenshots', href: '#screenshots' },
      { label: 'Capabilities', href: '#capabilities' },
      { label: 'Modules', href: '#modules' },
      { label: 'Install', href: '#install' },
      { label: 'Changelog', href: '#changelog' }
    ],
    themeToggleLabel: 'Toggle light or dark theme',
    installNavCta: 'Install',
    hero: {
      badge: 'Ready for Antigravity 2.35.1 – 2.40.0',
      badgeNote: 'Non-invasive local plugin',
      titleLine1: 'The flagship native workbench',
      titleLine2: 'for Antigravity 2.0',
      lead: "v1.6.0 upgrades to Plugin API 4 (a fully plugin-agnostic core with auto-upgrading v3.0.0 plugins), adds a built-in top-bar Mobile Link tab, and redesigns Settings into an online Plugin Marketplace.",
      primaryCta: 'Copy one-line prompt for your Agent',
      primaryCtaCopied: 'Prompt copied — paste it to your Agent',
      secondaryLink: 'View CLI & ZIP install',
      metaLicense: 'MIT Open Source',
      metaPlatform: 'Tested on macOS | Win / Linux / WSL2 scripts included',
      tabs: [
        { id: 'workbench', label: 'Workbench & File Tree' },
        { id: 'telemetry', label: 'Dashboard & Cache' },
        { id: 'optics', label: 'Live Themes' }
      ]
    },
    demo: {
      windowTitle: 'Antigravity Max — agy-max',
      searchHint: '⌘⌥F Search chats',
      bellLabel: '2 Active',
      sidebarPriorityTitle: 'Priority',
      sidebarPriorityItems: [
        { title: 'Cold-start router & side panel fix', meta: 'Running', active: true, badge: 'live' },
        { title: 'prod-gpu-01 training log audit', meta: 'SSH', active: false, badge: 'ssh' }
      ],
      sidebarFoldersTitle: 'Workspaces & Folders',
      sidebarFolders: [
        { name: 'agy-max', count: '6', active: true },
        { name: 'gpu-cluster-scripts', count: 'SSH', active: false },
        { name: 'Archived chats', count: '14', active: false }
      ],
      goalLabel: '/goal Active',
      goalText: 'Add inline UTF-8 text editing with mtime conflict checks inside Side Panel File Tree',
      goalStepsDone: '3 / 4',
      chatUserPrompt: 'Add inline editing to the File Tree preview and verify mtime before overwriting.',
      chatThought: 'Mapped aux-file-tree.js and wired atomic temp-file replacement',
      chatReply: 'Inline editing is live in the right File Tree tab. Pressing ⌘S compares disk mtime first and asks before overwriting external changes.',
      diffFiles: '2 files changed',
      composerPlaceholder: 'Continue chatting, or run /goal, /code-review, /compact...',
      gitBranch: 'main',
      contextModeLabel: 'Switch Ring / Liquid Vial',
      contextRingName: 'Ring',
      contextVialName: 'Liquid Vial',
      contextUsed: '68%',
      contextDetail: '97.4% cache hit',
      speedValue: '148 tok/s',
      sidePanelTabs: ['Overview', 'File Tree'],
      fileTreeTitle: 'File Tree',
      editBtn: 'Edit inline',
      saveBtn: 'Save ⌘S',
      savedToast: 'Verified mtime and saved atomically',
      editorHint: 'Edit UTF-8 text in place; files >192 KB stay read-only',
      telemetryStats: [
        { label: 'Weekly calls', value: '312', sub: 'Local + SSH transcripts' },
        { label: 'Cache hit rate', value: '97.4%', sub: 'Cold starts filtered out' },
        { label: 'Avg speed', value: '148 tok/s', sub: '1.8s time to first token' },
        { label: 'Cache drops', value: '2 flagged', sub: 'Short-interval alerts' }
      ],
      heatmapTitle: '53-week local activity heatmap',
      heatmapSub: 'Read-only local SQLite parsing — zero telemetry leaves your machine',
      anomalyTitle: 'Cache anomaly detector',
      anomalyRow: '14:22:08  |  agy-max  |  42s gap dropped to 11%  |  System prompt changed',
      opticsTitle: 'Preview the four curated themes live (plus custom HD image themes in-app)',
      opticsSub: 'Install the Themes module in Settings to switch curated dual-mode themes in one click, or upload any local PNG / JPG / WebP image for automatic palette extraction and frosted glass.',
      palettes: [
        { id: 'everforest', name: 'Everforest Mist', desc: 'Misty pine sage and warm washi paper built for effortless reading', mode: 'Light / Dark' },
        { id: 'aurora', name: 'Aurora Glass', desc: 'Deep fjord midnight paired with polar emerald and iris horizon glow', mode: 'Dual-mode' },
        { id: 'vesper', name: 'Vesper Gold', desc: 'Brushed onyx carbon anchored by warm champagne-gold accents', mode: 'Dual-mode' },
        { id: 'kanagawa', name: 'Kanagawa Wave', desc: 'Ukiyo-e Prussian sea indigo, sakura coral, and soft sumi ink', mode: 'Dual-mode' }
      ],
      gaugeToggleTitle: 'Context indicator style',
      presetTitle: 'Custom HD Wallpaper',
      presets: ['Offline 2K WebP Store', 'Auto Palette Extract', 'Visibility Slider', 'Backdrop Blur']
    },
    screenshots: {
      heading: "Inside v1.4.7",
      subheading: "Captured in an isolated preview using the v1.4.7 release code and Antigravity 2.38 UI components with sample hosts, files and usage. Click an image to enlarge it.",
      zoomHint: "Click to enlarge",
      closeLabel: "Close preview",
      items: [
        { id: "usage-overview", tab: "Usage overview", title: "Usage overview", caption: "See requests, tokens and estimated cost together, then switch to individual events or model pricing." },
        { id: "server-manager", tab: "Server manager", title: "Server manager", caption: "Check GPU, free memory, disk space and recent conversations before choosing a server." },
        { id: "skill-sync", tab: "Select skills to sync", title: "Select skills to sync", caption: "Compare local and remote skills by content. Select missing skills in one click and review before copying." },
        { id: "add-server", tab: "Add an SSH server", title: "Add an SSH server", caption: "Set the host, port, user, sign-in method and optional jump host in one form." },
        { id: "remote-tree", tab: "Browse remote files", title: "Browse remote files", caption: "Expand a project directory in the SSH window. Open folders refresh while the File Tree is visible." },
        { id: "remote-preview", tab: "Preview remote source", title: "Preview remote source", caption: "Open a file to preview it. The toolbar offers editing, attaching it to a chat and downloading it." },
        { id: "module-settings", tab: "Module settings", title: "Module settings", caption: "Six modules start enabled. Select a card for its settings, or install Themes and the standalone proxy when needed." },
        { id: "theme-gallery", tab: "Theme gallery", title: "Theme gallery", caption: "Choose the native look, four light/dark palettes or a custom wallpaper. Auto fit keeps the entire photo visible on ultrawide screens." },
        {"id": "reply-suggestions", "tab": "Follow-up suggestions", "title": "Follow-up suggestions", "caption": "Click a suggestion to fill the composer. Other choices stay visible while you edit the draft."}
      ]
    },
    capabilities: {
      heading: 'Rebuilt around every high-frequency coding loop',
      subheading: 'From cutting agent tool round trips to editing project files in place and inspecting SSH sessions, every module earns its seat in daily engineering.',
      cards: [
        {
          id: 'fast',
          title: 'Built-in agy-fast accelerator (toggleable)',
          desc: 'Auto-deploys batched search, symbol outlines, atomic multi-file edits, concurrent checks, and startup snapshots out of the box. Turn off anytime in Settings without losing *.local.md rules.'
        },
        {
          id: 'filetree',
          title: 'Native Side Panel File Tree & inline edit',
          desc: 'Lives inside Antigravity’s native right Side Panel with instant filtering, code / image / notebook previews, ⌘S inline editing, and exact line:col jumps into Cursor, VS Code, Windsurf, Zed, or Kiro.'
        },
        {
          id: 'codex',
          title: 'Codex-style workflow suite',
          desc: 'Millisecond local + SSH chat search (⌘+⌥+F), active-sessions bell & Priority list, drag chats across projects or into the composer as @ mentions, editable long-paste chips, 1:1 Codex PowerSlider, /btw tree, and /goal bar.'
        },
        {
          id: 'prism',
          title: 'Curated themes & custom HD wallpaper (optional module)',
          desc: 'Install Themes for Aurora Glass, Vesper Gold, Kanagawa Wave, and Everforest Mist, or upload any HD image to extract harmonious accents with visibility and blur sliders; two-stage reasoning slider memory, code folding, and inline step diffs ship by default.'
        },
        {
          id: 'telemetry',
          title: 'Dual-ring quota, cache keep-alive & 53-week dashboard',
          desc: 'Inline 5h / weekly dual-ring quota and wavy breakdown popover next to the model selector, plus local SQLite/JSONL analytics tracking cache reuse, 14-request speed sparklines, and CHECKPOINT compaction usage. The cache window is estimated from the observed hits of each model, with optional keep-alive for idle conversations before it expires. Chinese units and live CNY rates are supported, and usage never rolls back on locked DBs.'
        },
        {
          id: 'ssh-proxy',
          title: 'Top-bar SSH server bar & memory guard',
          desc: 'The server bar at the top of the window switches between the local machine and each SSH server, and closing a tab keeps its remote service running. A server that cannot reach Google uses the desktop connection, and a missing Node.js is installed along with Max. The memory orb shows what each process really uses and collects unused objects in connected windows and clears verified orphan processes in one click.'
        }
      ],
      visuals: {
        fastBefore: 'Serial tool round trips',
        fastAfter: 'Built-in agy-fast batching',
        fastSwitch: 'One-click toggle in Settings',
        fileTreeSave: 'mtime safety guard',
        codexSearch: '18 matching turns  |  12ms',
        codexBell: '2 tasks running',
        codexGoal: '/goal pill with auto-pause & resume',
        telemetryRate: 'Cache reuse',
        telemetryAlert: 'Short-gap cache drop flagged',
        sshInput: 'ssh -p 2222 root@gpu-01 MyPass',
        sshParsed: 'Parsed root@gpu-01:2222',
        sshDropped: 'Password used once, never stored',
        proxyTag: 'One-click memory cleanup',
        keyringTag: 'Remote uses desktop network'
      }
    },
    modules: {
      heading: 'Modules: install only what you use',
      subheading: 'One lightweight core and nine modules. Six ship by default. Manage the three optional modules from Antigravity Max -> Settings. Modules you skip never load, use no memory, and add no settings.',
      defaultTitle: 'Installed by default',
      defaultBadge: 'Default',
      optionalTitle: 'Install on demand',
      optionalBadge: 'Optional',
      points: ['SHA-256 verified downloads from GitHub Releases', 'Bundled offline copy when you are offline', 'Uninstall keeps settings or purges them with keychain credentials', 'Upgrades from v1.4.x keep the modules you use', 'agy-<module> Dev-Local folders mount first']
    },
    credits: {
      heading: 'Open source, built openly on community craft',
      subheading: 'Non-invasive mounting, MIT licensed, local-first privacy, and clear credit to every upstream project that shaped it.',
      pillars: [
        {
          title: 'Why a native plugin instead of a separate wrapper?',
          body: 'Staying natively inside Antigravity 2.35.1+ means you keep every upstream feature the day it ships while gaining an opinionated workbench. The installer never modifies the app binary and cleanly uninstalls anytime.'
        },
        {
          title: 'Local-first privacy, sensitive tools on demand',
          body: 'Telemetry, full-text search, and file previews run locally without sending conversations anywhere. Themes and the no-TUN proxy are optional modules that never load until you install them; credentials live in the OS keyring and can be purged with the module.'
        }
      ],
      tableTitle: 'Open-Source Origins & Credits',
      upstreams: [
        {
          name: 'WhiteBr1ck/agy-powertools',
          url: 'https://github.com/WhiteBr1ck/agy-powertools',
          role: 'Core foundation (MIT)',
          desc: 'Local CDP mounting, SQLite/JSONL telemetry & 53-week dashboard, multilingual base, session branching, OS-keyring multi-account, and no-TUN proxy with seamless migration.'
        },
        {
          name: 'RMvdesi/obsidian-prism',
          url: 'https://github.com/RMvdesi/obsidian-prism',
          role: 'Optical & UX inspiration (clean-room)',
          desc: 'Four optical palettes, scene presets, liquid vial context indicator, reasoning slider, code folding, inline step diffs, and workbench design language.'
        },
        {
          name: 'INK-Q/agy-fast',
          url: 'https://github.com/INK-Q/agy-fast',
          role: 'Bundled default accelerator (MIT)',
          desc: 'Bundles batch_search, apply_edits, quick_outline, read_slices, run_checks, and SessionStart snapshots out of the box with a one-click Settings toggle.'
        },
        {
          name: 'imhanjie/agy-theme-pure',
          url: 'https://github.com/imhanjie/agy-theme-pure',
          role: 'Native polish and details (MIT)',
          desc: 'Localized system context menus, Codex and Claude Code dual-mode palettes with font smoothing, per-category context usage, the 12-second cold-start reopen, and the stock Settings entry.'
        },
        {
          name: 'baocode-dev/baocode',
          url: 'https://github.com/baocode-dev/baocode',
          role: 'Chat interaction design reference (independent implementation)',
          desc: 'The nested /btw side-chat tree, numbered inline image chips with hover preview, and other chat interaction designs.'
        }
      ],
      communityNote: 'Also grateful to the LINUX DO community for everyday tooling ideas and open-source discussion.',
      noticeLink: 'Read third-party notices (NOTICE.txt)'
    },
    install: {
      heading: 'Install in 10 seconds, keep all your settings',
      subheading: 'Uses Node.js >= 22.13 or falls back to Antigravity’s bundled agy-node. Zero npm install and no admin privileges required.',
      agentBadge: 'Recommended',
      agentTitle: 'Option 1: One-line prompt for your Agent',
      agentDesc: 'Copy this prompt and send it to Antigravity (or Claude Code / Codex). It reads the guide, installs silently, and preserves your existing chats and preferences:',
      agentPrompt:
        'Please install Antigravity Max from https://github.com/wangbingnan136/agy-max : read docs/INSTALL_AGENT.md first, run the unified installer without closing my active window, keep my existing chats and settings intact, and verify the installed version when done.',
      copyBtn: 'Copy prompt',
      copiedBtn: 'Copied',
      cliTitle: 'Option 2: Command line & Release ZIP',
      cliDesc: 'Download and extract the latest ZIP from GitHub Releases (or clone the repo), then run the installer. Re-installing preserves preferences, and in-app updates verify SHA-256 with automatic rollback. Use this ZIP overlay once when upgrading from v1.4.4 or earlier.',
      platforms: [
        {
          name: 'macOS',
          status: 'Primary tested',
          statusTone: 'tested',
          cmd: 'sh ./install.sh',
          note: 'Open stock Antigravity afterwards; no extra launcher icon is created.'
        },
        {
          name: 'Windows PowerShell',
          status: 'Scripts included (untested)',
          statusTone: 'community',
          cmd: 'powershell -NoProfile -ExecutionPolicy Bypass -File .\\install.ps1',
          note: 'Includes Windows + WSL2 (NAT / Mirrored) compatibility scripts; feedback and PRs welcome.'
        },
        {
          name: 'Linux / WSL2',
          status: 'Scripts included (untested)',
          statusTone: 'community',
          cmd: 'sh ./install.sh',
          note: 'Uninstall via sh ./uninstall.sh, or pass --keep-settings to retain preferences.'
        }
      ],
      copyCmdLabel: 'Copy command',
      links: [
        { label: 'Download ZIP on GitHub Releases', href: RELEASES_URL },
        { label: 'Full v1.6.1 release notes', href: `${REPO_URL}/blob/main/docs/releases/v1.6.1.md#english` },
        { label: 'Read Agent installation guide', href: INSTALL_GUIDE_URL },
        { label: 'View Prism compatibility notes', href: PRISM_DOC_URL }
      ]
    },
    changelog: {
      heading: 'Changelog',
      subheading: 'Firmly committed to tracking every official Antigravity release right away, shipped with SHA-256 bundles and full unit tests.',
      allReleasesLabel: 'View all releases on GitHub',
      entries: [
        {
          version: 'v1.6.1',
          tag: 'Latest',
          title: 'Quota refresh, plugin downloads, and conversation fixes',
          highlights: [
            'Cut idle account writes and quota requests. Telemetry also shows live five-hour quota on v1.6.0 without replacing weekly quota.',
            'Plugin catalog requests and downloads honor core proxy settings, and the marketplace no longer reinstalls the retired proxy plugin.',
            'Keep /btw side chats separate from subagents and improve how completed subagents appear in Mobile Link.'
          ]
        },
        {
          version: 'v1.6.0',
          tag: '',
          title: 'Plugin-agnostic core (API 4), built-in Mobile Link & online Plugin Marketplace',
          highlights: [
            'Plugin API 4 removes hardcoded plugin catalogs, settings and UI from the core so plugin updates only touch agy-max-plugins; installed plugins auto-upgrade to signed v3.0.0 builds after reopening while API 2/3 builds stay available for older cores.',
            'Built-in top-bar Mobile Link tab (thanks to @ZhuAndiliba for PR #149) pairs with mobile clients directly from core, hardened with concurrency-safe locks, safer project binding and full CodeQL security fixes.',
            'Settings is redesigned as an online Plugin Marketplace with unified search, live catalog refresh, one-click installs, compact directory + live inspector, and fixes for offline collection listing and API 4 host UI primitives.'
          ]
        },
        {
          version: 'v1.5.3',
          tag: '',
          title: 'Telemetry owns its UI, plugin API 3',
          highlights: [
            'The dashboard, quota and pricing pages, telemetry settings, the composer context/cache/speed/quota/stall indicators, and keep-alive, auto-compact and error explanations moved from the core into the Telemetry plugin; nothing you see changes, verified screen by screen in a live window.',
            'Plugin API 3 stays compatible with API 2: a conversation-panel slot, named services and host-event hooks; the plugin catalog can list one build per core API and the core installs the newest it can run.',
            'v1.4.5 – v1.5.2 upgrade in-app and Telemetry switches to 2.2.0 in the background after reopening; v1.5.2 can still install Telemetry 2.0.0.'
          ]
        },
        {
          version: 'v1.5.2',
          tag: '',
          title: 'Core and plugins split, plus the new Desktop Pet plugin',
          highlights: [
            'The core update package drops from 13.15 MB to 3.39 MB: plugins are signed and released from agy-max-plugins, checked for signature, digest and plugin API version before install, and only offered when built for your core; install the recommended set in one click or import an offline package.',
            'Each plugin version runs from its own directory and rolls back if it fails to load; uninstall stops before it deletes, failed cleanup can be retried, purge keeps data another plugin still uses, and saving settings no longer drops keys the core does not know.',
            'New optional Desktop Pet plugin: a pixel puppy to chat with that watches connected windows and alerts you outside quiet hours, keeping its memory and notes in its own workspace.',
            'v1.4.5 – v1.5.1 upgrade in-app and installed plugins switch over in the background; Managed agy-fast is a separate plugin, and SSH hosts receive this desktop\'s signed plugin packages.'
          ]
        },
        {
          version: 'v1.5.1',
          tag: '',
          title: 'Support for the latest Antigravity 2.40.0 and the new Live Burn Meter module',
          highlights: [
            'Antigravity 2.40.0 support: 2.40 serves the local window over http instead of https, so v1.5.0 could not find it and failed to start (#140). Max now recognizes both, and Omni built-in previews follow suit. Native component bindings and all 102 UI test IDs Max relies on were checked against the official 2.39.0 and 2.40.0 builds; none were lost in 2.40.',
            'New optional Live Burn Meter module: the three Overview cards roll tokens, cost and requests in real time with streaming estimates, per-request settlement, sub-second background chat and subagent sync, plus settlement particles and COMBO streaks (#137, thanks @ZhuAndiliba).',
            'After edits or rollbacks, session stats, export, restore and full-text search keep only the current branch, and parallel tool results are kept; Gemini 4 Neon uses a 512K context fallback with a new 512K auto-compaction option; SSH remotes prefer a Node with node:sqlite and ask for Node.js 22.13+ when none is found.',
            'The cold-start reopen window widens to 30 seconds and the macOS host lookup is fixed (#138); install and update locks publish atomically, expire and recover from crashes, so an interrupted run no longer blocks the next update.'
          ]
        },
        {
          version: 'v1.5.0',
          tag: '',
          title: 'Zero-reload 2.39+ cold starts, granular SSH upgrades, and remote dashboard caching',
          highlights: [
            'Eliminated the extra full-page reload on Antigravity 2.39+ startup across plugin relaunches and Windows Desktop / Start Menu / Taskbar .lnk shortcut cold starts by unwrapping /main.js over browser CDP before first execution (#127), stamping AppUserModelID so taskbar pins never duplicate.',
            'Top-bar SSH badges and upgrade cards distinguish Max-only updates from server updates, updating remote Max in place without restarting the remote service, with manual version checks and local-bundle fallback when GitHub is unreachable.',
            'Remote SSH dashboard RPCs add ifStamp short-circuit caching, per-host caches, gzip compression, and deduplicated quota observations (#133, thanks @ZhuAndiliba) for snappy high-latency dashboards.',
            'Memory boost drops self-inflicted WAL RSS overhead and broadens GC across all targets (#135); Overview heatmap cells show instant hover readouts (#128); Diagnostics MCP switches restart only the toggled server in 3–7 s (#130).'
          ]
        },
        {
          version: 'v1.4.10',
          tag: '',
          title: 'Stall hint, Diagnostics tab, low-quota alerts, and Windows WSL hosts',
          highlights: [
            'A composer hint lights up when a running task stops making progress, with copyable diagnostics; the new Max Diagnostics tab adds conversation recovery, MCP status with a per-server on/off switch, and a client update guard.',
            'Added low-quota alerts, Overview spend by project, plain-language error explanations, and an opt-in auto-compact threshold that runs native /compact after the reply once context reaches your size; plugin toasts work again on 2.39.',
            'Windows lists local WSL distros and sets up an on-demand, daemon-free SSH bridge (#122); skill sync runs in the background with live progress; macOS no longer installs a duplicate Max launcher, and the background inspector exits with the client.',
            'Reply chips stay after a pick and insert at the caret (#121), the light sidebar follows the native theme (#120), Overview opens instantly (#124), and the narrow settings drawer no longer covers window buttons (#123); bundled agy-fast v0.3.5 keeps the MCP servers you disabled.'
          ]
        },
        {
          version: 'v1.4.9',
          tag: '',
          title: 'Deep Antigravity 2.39.0 quota & panel compatibility, calibration hardening, and upstream sync commitment',
          highlights: [
            'Restored live quota on Antigravity 2.39.0 by wiring core.cloudCodeService.retrieveUserQuotaSummary with its boolean signature while preserving 2.35.1 – 2.38.0 fallbacks, bringing back Overview quota bars, composer rings, Home Studio quota, and weekly USD estimates.',
            'Adapted side-question (/btw) pane detection and tab closing to 2.39.0 sidePanelV2.conversationPanes and pruneTabs, handled unwrapped getSlashCommands arrays for background /compact, and enabled in-place buildHash hot-swapping for native-client.js.',
            'Matched composer quota rings to exact model pools, prevented cap drift across refreshes, pooled Orchestrator execution steps under Hydrogen, added Flash Low pricing, fixed PPT image extraction and local paths on blank chats (#116), tinted Windows/Linux themed caption buttons (#119), retired composer prediction and custom AI providers, and hardened SSH/Colab safety.',
            'Steadfast upstream commitment: whenever Antigravity ships a new client build or internal refactor, we inspect and ship matching compatibility updates right away so your workflow never misses a beat.'
          ]
        },
        {
          version: 'v1.4.8',
          tag: '',
          title: 'Antigravity 2.39 compatibility, Colab Drive workspaces, and Carbon quota calibration',
          highlights: [
            'Compatible with Antigravity 2.39.0 IIFE bundle isolation: unwraps /main.js in memory, updates media-paste and theme-seed hooks, and reloads once without cache when a window opened before CDP attached.',
            'Stopped stale update-state.json failures from overwriting update-check results in the fallback pane, expired terminal states after 10 minutes, cleared leftover state on manual installs, and routed update checks and downloads through configured or environment proxies.',
            'Added Google Drive-backed Colab SSH GPU hosts that persist ~/workspace, a dedicated Python venv, chats and sign-in state on Drive, with flush-checked manual shutdown by default, compute unit display and optional 30-minute idle auto-stop.',
            'Distinguished Carbon and Argon quota pools with calibrated per-model weekly USD cap estimates and safety-review accounting; streamlined Memory Guard to a single under-composer pill and refreshed the plugin and macOS launcher icons.'
          ]
        },
        {
          version: 'v1.4.7',
          tag: '',
          title: "Remote files and skills, a sortable chat queue, and photo themes",
          highlights: [
            "Open Servers in the local strip to inspect GPU, memory, disks and recent conversations. The add-server form supports jump hosts and multiple sign-in methods. Connection progress and errors appear directly in the strip. Upgrading a server no longer locks the window or loses its sign-in.",
            "Browse, search and edit server files in the SSH window. Download a file or a folder as a ZIP and cancel in progress. Sync selected local skills from a server tab after reviewing content differences.",
            "Drag pending messages into order. Retries preserve that order. Click a suggested next step to start an editable draft. Long pastes in /goal remain references, and the move-to-project submenu works again. New projects appear in the sidebar before their first conversation.",
            "Settings pairs each module card with its own drawer. Themes offers four light/dark palettes and colors sampled from a photo. Auto fit shows the whole picture. Fill screen enables cropping and vertical adjustment.",
            "Overview brings requests, errors, quotas and pricing together. Weekly USD estimates identify calibrated groups and prior-cycle references. SSH hosts keep separate histories. Memory boost reports changes below 30 MiB as normal fluctuation.",
            "Account switching and thinking/activity translation have been removed. Existing account records survive an in-place upgrade and composer prediction remains available. Update in-app from v1.4.5 or v1.4.6. Use the release ZIP for earlier versions."
          ]
        },
        {
          version: 'v1.4.6',
          tag: '',
          title: 'Memory guard, SSH server bar and per-model cache windows',
          highlights: [
            'New default module, Memory Booster & Guard: a draggable memory orb shows what each process really uses. One click clears idle conversation caches, orphan processes and idle database WAL files without interrupting running tasks, and an oversized language server can be restarted once everything is idle.',
            'New default module, Top-Bar SSH Server Tabs, replaces Single-Window SSH Projects: switch between native local and remote windows from the top of the window. A host that cannot reach Google can use the desktop connection while the desktop is online. Supported Linux hosts can install a user-local Node.js and sync Max. Save active work: a service missing the required environment may restart once.',
            'Cache windows are estimated from the observed hits of each model. Keep-alive can cover several idle conversations, with separate limits for keep-alive and hot compaction. Low quota pauses keep-alive without hiding cache warmth; the threshold defaults to 15% and can be turned off.',
            'Korean is available, and system context menus and slash command descriptions follow the interface language. The stock Settings sidebar has a Max entry, and Interface & Optics adds Codex and Claude Code palettes. Long-paste chips can be edited before and after sending, and plain-text pastes from 1 to 32 MiB are saved as local file mentions.',
            'Removed automatic account switching on quota exhaustion; manual switching is unchanged.',
            'Update in-app from v1.4.5. From v1.4.4 or earlier, install the release ZIP over the current copy without uninstalling.'
          ]
        },
        {
          version: 'v1.4.5',
          tag: '',
          title: 'Document and image paste, settings navigation and upgrade compatibility',
          highlights: [
            'Open and reveal files in Windows Explorer. Send verified side-chat turns back to their parent, remove chats from a project in the sidebar, and retry a move if its database is busy. The goal editor has a refreshed layout and visible keyboard focus.',
            'Browse settings by category or search, use drawer cards in the sidebar, and select Japanese as the interface language.',
            'Document indexes, long-paste chips and optional full-resolution image paste are available. CSV and TSV cells retain their full contents, with an original-file index or native attachment for larger documents.',
            'Fixed usage undercounting on Node 22.13, provider key handling, and retrying a failed uninstall. Configuration backups now include document, paste and image preferences.',
            'To upgrade from v1.4.4 or earlier to v1.4.5, download the release ZIP, extract it and install over your current copy once. Older updaters cannot validate the new document component.'
          ]
        },
        {
          version: 'v1.4.4',
          tag: '',
          title: 'Implicit cache warmth pill, auto keep-alive, and Page-1 prefix lock',
          highlights: [
            'A 5-minute implicit cache countdown pill now sits under the composer; with auto keep-alive on, idle long chats get a silent, reverted ping every 4m15s, then a warm /compact once pings run out, pausing itself on low hit rate or low quota.',
            'The Page-1 system prompt is frozen so /goal checklists, inline images, and mid-session toggles go to the end of the message instead of invalidating the cached prefix; a new Context & Cache settings tab exposes three fill-in thresholds.',
            '/btw side chats can be archived, restored, and permanently deleted; forked and side chats no longer double-count parent usage; request overrides (compaction target, stage updates, etc.) no longer silently stop working after a cold-start login.'
          ]
        },
        {
          version: 'v1.4.3',
          tag: '',
          title: 'AI thinking translation & intent prediction, Codex PowerSlider, dual-ring wavy quota, and long-paste attachments',
          highlights: [
            'This release introduced thinking and activity translation (since removed), as well as composer intent prediction (also since removed).',
            'Replicated the 1:1 Codex two-stage spring-physics PowerSlider with Max aurora & particle effects; added an inline 5h / weekly single- or dual-ring quota indicator with an animated wavy popover; auto-attached long plain-text pastes as private pasted-N.txt files.',
            'Drop sidebar conversations onto the composer to insert @ mentions and fixed voice buttons with "Restyle composer card" on (thanks @andrew05060414); added a 14-request speed sparkline, Chinese 万/亿 units & live CNY rates, CHECKPOINT compaction usage, and native update_steps progress.',
            'Added narrow-window Overview pinning, live settings search & two-step Reset guard, GitHub Atom feed update fallback, built-in HTTP/SOCKS5 proxy tunneling, and launcher postUpdateMode; fixed split-pane and /btw unread state, SSH :line:col links, per-module script isolation, keychain purges, and SSH boundary checks.'
          ]
        },
        {
          version: 'v1.4.2',
          tag: '',
          title: 'Modular install, drag conversations between projects, nested /btw side chats, and an Updates tab',
          highlights: [
            'Split into 1 core + 8 hot-pluggable modules: 4 everyday modules by default, while Optics, Multi-Account, Proxy and SSH Projects install on demand from Antigravity Max -> Modules (SHA-256 verified, offline fallback, keep or purge data on uninstall). Upgrades from v1.4.x keep the modules you use.',
            'Drag a conversation onto another project; /btw side questions fold under their main conversation; the native model list no longer flashes when adjusting effort.',
            'The "All" settings tab became "Updates" with one-click auto-update and release notes; speed now counts decode-phase tok/s and usage stats never zero out or roll back on a locked database.',
            'Safer SSH boundary and cleaner remote output, full-size macOS Keychain secrets, and agy-fast v0.3.2. Upgrading from v1.4.1 or earlier needs one manual reinstall; in-app updates work again afterwards.'
          ]
        },
        {
          version: 'v1.4.1',
          tag: '',
          title: 'Sturdier SSH connections and transfers, image context menu fix, local wallpaper removed',
          highlights: [
            'A dropped SSH handshake is retried once (the command had not started, so it never runs twice); persistent failures are reported as network or gateway problems instead of a wrong key.',
            'Transfers fall back to the legacy scp protocol on servers without sftp, and one-click passwordless login now creates a dedicated key per server with IdentitiesOnly enabled.',
            'Fixed [Image #N] image chips swallowing right clicks, which kept the image context menu from opening.',
            'Removed the barely visible local wallpaper that squeezed the chat layout; leftover wallpaper settings are ignored. Fully quit and reopen Antigravity after upgrading.'
          ]
        },
        {
          version: 'v1.4.0',
          tag: '',
          title: 'Single-window SSH Remote Projects, inline image chips, dynamic marketplace translation & Win11 hardening',
          highlights: [
            'Added SSH Server under Create Project -> Remote -> + Add Resource for single-window Linux remote projects without remote re-auth, complete with built-in MCP, detached long-running jobs, remote image/notebook viewing, per-project Skill/Plugin scoping, remote File Tree & Git Diff, cross-machine transfers, and built-in SSH Terminal.',
            'Added [Image #N] inline image mention chips with lightbox navigation and a Show more / Show less toggle for long clamped user messages.',
            'Added dynamic Chinese translation with caching for the plugin marketplace catalog and detail views.',
            'Hardened Windows 11 Credential Manager, loopback CDP proxy bypass, SSH path handling, and staging retries, alongside upstream Prism and workbench fixes.'
          ]
        },
        {
          version: 'v1.3.0',
          tag: '',
          title: 'Inline File Tree editing, Kiro & system editor fallback, and /goal resume',
          highlights: [
            'Edit UTF-8 code and text files right inside the Side Panel File Tree preview; ⌘S / Ctrl+S verifies file mtime before atomic replacement and preserves CRLF line endings.',
            'Added Kiro and System text editor fallback to Preferred external editor so files still open cleanly even when no IDE is installed.',
            'Redesigned floating /goal pill and inline checklist with auto-pause on abort and one-click continuation turn dispatch.',
            'Fixed File Tree mounting in brand-new chats and added support for plugin:// sidecar page hosts.'
          ]
        },
        {
          version: 'v1.2.0',
          tag: '',
          title: 'Antigravity 2.35.1+ compatibility & native Side Panel File Tree',
          highlights: [
            'Adapted sidebar pinning, router lifecycle, and macOS Helper bundle paths to eliminate cold-start white screens and React #311 errors.',
            'Integrated a dedicated File Tree tab right inside Antigravity’s native right Side Panel with filtering, code / image / .ipynb previews, and folder mounting.',
            'Added persisted Priority time windows and a Codex-style archived chats manager with batch restore and deletion.',
            'Immediate post-/compact context projection, incremental SQLite caching for >12 session DBs, and loopback / multi-account hardening.'
          ]
        },
        {
          version: 'v1.1.0',
          tag: '',
          title: 'Bundled agy-fast accelerator & open-source attribution',
          highlights: [
            'Bundled INK-Q/agy-fast out of the box with a one-click Settings toggle that safely preserves custom *.local.md rules.',
            'Added clear open-source credits across bilingual docs, NOTICE.txt, and Settings -> About.'
          ]
        },
        {
          version: 'v1.0.0',
          tag: '',
          title: 'Initial Antigravity Max standalone release',
          highlights: [
            'Launched the all-in-one workbench with seamless settings, goals, and keyring migration from agy-powertools.',
            'Unified under-card Git & telemetry strip, ⌘+⌥+F full-text search, Prism optics, liquid vial gauge, SSH paste parsing, and no-TUN proxy.'
          ]
        }
      ]
    },
    footer: {
      license: 'MIT License',
      links: [
        { label: 'GitHub', href: REPO_URL },
        { label: 'Releases', href: RELEASES_URL },
        { label: 'Issues', href: ISSUES_URL },
        { label: 'Third-party notices', href: NOTICE_URL },
        { label: '简体中文', href: './zh/' }
      ]
    }
  }
};
