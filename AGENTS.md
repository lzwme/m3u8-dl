# AGENTS.md

本文件为 AI Agent 操作本仓库（`@lzwme/m3u8-dl`）提供指引。

**只写规则与不变量，不写会腐的快照。** 路由清单、页面数量、依赖版本、导出的类型列表这类信息一律以代码为准，用 CodeGraph 或 grep 定位；把它们抄进本文件只会制造「文档说 A、代码是 B」的误导。凡是本文件没有的，一律以代码为准。

## 常用命令

- **安装依赖**：`pnpm install`。必须用 pnpm（workspaces），锁文件已 gitignore。
- **开发**：`pnpm dev` — 并发运行 `dev:sdk`（`tsc -p tsconfig.cjs.json --watch`）、`dev:server`（`nodemon bin/m3u8dl.js server --debug`）、`dev:frontend`（Vite 5173）。前端 dev 将 `/api`、`/ws` 等代理到 6600，需先起后端。
- **编译 SDK**：`pnpm build:cjs` — `src/**` → `cjs/`（CommonJS + d.ts）。改 `src/` 后必须重编译，CLI 与前端代理都加载 `cjs/` 产物。
- **全量构建**：`pnpm build` = `clean` → `build:cjs` → `build:frontend` → `build:capture`。前端输出到根 `client/`，油猴脚本输出到 `client/m3u8-capture.user.js`。
- **检查/格式化**：`pnpm lint`（根包 Biome）、`pnpm lint:all`（根 + capture + frontend）、`pnpm format`、`pnpm fix`、`pnpm fix:all`。
- **测试**：`pnpm test` = lint + 类型检查 + 单元测试。单元测试用 Node 内置 `node:test`，经 `tsx` 加载 TypeScript 源码，单跑用 `pnpm test:unit`，只看类型用 `pnpm typecheck`。测试文件放 `test/*.test.ts`（`tsconfig.test.json` 与测试 glob 都只认这个后缀；`node --test test/` 会把目录下的其它文件也当成用例，不要用目录模式）。`test/test-video-parser.ts` 是与当前 API 失同步的遗留脚本，已被排除在测试、类型检查与 lint 之外。
- **清理/发布/文档**：`pnpm clean`（依赖 `flh`）、`pnpm release`（build + standard-version）、`pnpm doc`（typedoc → `docs/api`，并构建 portal）。
- **CLI 调试**：`node bin/m3u8dl.js <url> --debug`、`node bin/m3u8dl.js server -p 6600 -t <token>`、`node bin/m3u8dl.js search -u <采集站api>`。

## 架构

### Monorepo

根包是核心 SDK + CLI（`main: cjs/index.js`，bin `m3u8dl`）。`packages/*`：`frontend`（Vue 3 SPA）、`m3u8-capture`（油猴脚本，IIFE 单文件）、`portal`（落地页 SPA）、`m3u8dl-app`（Electron）。根 `skills/` 为随 npm 包发布的 Agent Skill 文档（无构建产物）。

关键约定：**根 `client/` 同时是前端产物目录和后端 Express 静态目录**，所以 `build:frontend` 之后后端才服务到新 UI。

### 编译布局

源码只有 `src/`，产物 `cjs/`（target ESNext、module Node16、strict 但 `strictNullChecks:false`），文件名一一对应。`tsconfig.cjs.json` 是唯一编译入口。

根 `package.json` 无 `"type": "module"`，产物是 CommonJS，因此 Node16 解析下相对 import 写不写扩展名都能编译（仓库中两种写法并存）。**显式写 `.ts` 扩展名必然报错**；若将来产出 ESM 构建，相对 import 必须补 `.js` 扩展名。

### 下载核心链路

`src/lib/m3u8-download.ts` 的 `m3u8Download(url, options)` 是主入口：`formatOptions` 规范化参数 → `parseM3U8` 解析播放列表 → `WorkerPool`（`worker_threads`，worker 内 `ts-download.ts` 完成 AES-128 解密与**断点续传**：已存在且大小一致的分片直接跳过）→ 失败分片延迟重投（上限 3 次）→ 全部完成后 `m3u8Convert` 合并 → 按 `delCache` 删缓存。

- **合并策略可插拔**：`m3u8-convert.ts` 的 merger 注册表（`support`/`merge`/`priority`）按容器类型（`ts` | `fmp4`）选择策略；新增封装格式用 `registerMerger` 扩展，**勿在下载器里写分支**。外挂音轨的合成也收敛在该模块（`muxExternalAudio`），下载器只做编排。
- **maxFailedRatio**：分片下载存在失败时不直接失败，而是产出 `.partial` 文件（保留缓存以便续传补片）。默认 `0` 表示必须全部分片成功；`0 < v <= 1` 为允许的失败率阈值。
- 边下边播：`lib/local-play.ts` 的 `toLocalM3u8` 用已落盘 ts 拼本地 m3u8，`localPlay` 起本地静态服务并跳转 `https://m3u8-player.lzw.me?url=...`。
- 批量入口 `src/m3u8-batch-download.ts`：按 `options.type` 分派（`parser`→`VideoParser.download`、`file`→`fileDownload`，其余→`m3u8Download`）；空闲 worker 多时 `preDownLoad()` 预取下一集。
- 缓存布局：`<cacheDir>/<md5(url)>/` 下为分片、`info.json`、`ffconcat.txt`（成功后删）；`<cacheDir>/` 根下为 `config.json`、`cache.json` 等服务端状态文件，以及**登录态账号库 `accounts.json`（权限 0600）**。

### ffmpeg

ffmpeg 是**可选组件**，按需获取，不随包发布。**不可用时只应让相关功能受限，绝不能让已经成功的下载被判为失败**。

- 所有 ffmpeg 调用统一取 `options.ffmpegPath || 'ffmpeg'`；探测走 `isSupportFfmpeg`（`src/lib/utils.ts`，带缓存），安装或改路径后必须 `clearFfmpegTestCache()`。
- 按需安装与探测在 `src/lib/ffmpeg-manager.ts`；服务端的封装在 `src/server/ffmpeg-manager.ts`（`FfmpegManager`），负责状态、下载源、下载、取消与广播。
- 探测顺序是 **configured → managed → system**，托管目录规则（`getManagedFfmpegDir` 与 `base-dir.ts` 的 `getBinDir` 同源）：`DS_FFMPEG_DIR` > `DS_BASE_DIR/bin` > `<cacheDir>/../bin`。
- 下载 ffmpeg **必须用 GET**：镜像站对 HEAD 返回 404，不要改回 fe-utils 的 `download()`。
- 不再依赖 `ffmpeg-static` 包；README/示例中也不得再引导用户使用它。

### 服务端（`src/server/`）

`DLServer` = Express 5 + `ws`，默认端口 6600，缓存目录 `~/.m3u8-dl/cache`。

- **路由与广播**：REST 路由**按功能域**注册在 `initRouters()` 调用的各个 `registerXRouters` 方法里（`registerBaseRouters` / `registerStorageRouters` / `registerSearchRouters` / `registerSubscriptionRouters` / `registerFfmpegRouters` / `registerTaskRouters` / `registerLocalRouters` / `registerConversionRouters` / `registerAccountRouters`）。新增路由请放进语义最接近的那一个，不要新开方法。需要主动推送的状态经 `wsSend(type, data)` 广播；WS 鉴权失败 `close(1008)`。
- **鉴权与文件访问**：token 比对 `md5(token).slice(0,8)`（`auth.ts` 用 `timingSafeEqual` 比较并按 socket IP 限流失败尝试）；`/localplay` 始终限制在 cacheDir/saveDir 内（`safe-serve.ts` 做 realpath 边界校验，支持根内相对路径与根内绝对路径），`limitFileAccess` / `DS_LIMTE_FILE_ACCESS` 已失效。敏感配置字段由 `routes/base.ts` 脱敏，保存时 `saveConfig` 用 `context.ts` 的固定键白名单而非 `in` 判断。
- **持久化**：`config.json`（`webOptions` + `dlOptions`，载入时 `assign` 合并）与 `cache.json`（`[url, CacheItem][]`，`resume→pause`，防抖 1s 落盘，`immediate` 跳过窗口）。并发上限 `webOptions.maxDownloads`。
- **监听地址切换**：`/api/host` 先返回响应再在连接关闭后异步调用 `rebind`（严禁在请求处理中 `await oldServer.close()`，否则等待当前 HTTP 连接结束形成自锁）；`rebind` 内部负责失败回滚旧监听。
- **环境变量**：目录与监听类在 `src/lib/base-dir.ts` 与 `DLServer.options` 集中派生，业务默认项在 `cfg.dlOptions`/`cfg.webOptions` 读取，命名以 `DS_` 为主。**新增环境变量时必须同步登记到本清单**，并在代码里用同一个常量来源。目录与监听相关：`DS_BASE_DIR`（默认 `~/.m3u8-dl`）、`DS_CACHE_DIR`、`DS_FFMPEG_DIR`、`DS_LOG_DIR`、`DS_LOG_RETENTION_DAYS`、`DS_CONFIG_PATH`、`DS_SAVE_DIR`、`DS_HOST`（默认 `127.0.0.1`）、`DS_PORT`、`DS_CACHE_RETENTION_DAYS`；其余：`DS_SECRET`（访问密码）、`DS_TOKEN`（`DS_SECRET` 的别名）、`DS_DEBUG`、`DS_FFMPEG_PATH`、`DS_FFMPEG_MIRROR_PREFIX`、`DS_YTDLP_PATH`（别名 `YTDLP_PATH`）、`DS_DOWNLOAD_BACKEND`、`DS_ARIA2_RPC_URL`、`DS_ARIA2_SECRET`、`DS_PROXY_MODE`、`DS_PROXY_URL`、`DS_NO_PROXY`、`DS_NOTIFY_TYPE`、`DS_NOTIFY_EVENTS`、`DS_NOTIFY_DIGEST`（`daily` 开启每日汇总）、`DS_NOTIFY_WEBHOOK_URL`、`DS_NOTIFY_BARK_URL`、`DS_NOTIFY_TELEGRAM_TOKEN`、`DS_NOTIFY_TELEGRAM_CHAT_ID`、`DS_NOTIFY_FEISHU_URL`、`DS_NOTIFY_WECOM_URL`、`DS_SITE_RULES_URL`（站点规则包远程地址，空或 off 表示只用内置规则）。`DS_LIMTE_FILE_ACCESS`（`LIMTE` 是历史遗留拼写）已失效。解析器插件用非 `DS_` 的 `M3U8DL_PARSER_PLUGINS`。

### CLI（`src/cli.ts`）

commander。主命令收多个 url → `m3u8BatchDownload`；子命令 `server`、`search|s`（`lib/video-search.ts` + `lib/search-api/`，enquirer 交互）、`info`（打印 `VideoParser.parse` 结果）、`account`（账号库：`list`/`add`/`remove`/`check`）。`getOptions()` 统一处理 `--lang`、`--debug/--silent`；`--account <id|site>` 为任务指定账号。

### 登录态与请求头

登录态（Cookie）是**结构化数据**，不是可以随手拼进 `headers` 的字符串。

- **唯一入口**：`src/lib/credentials.ts` 的 `resolveRequestHeaders({ url, taskHeaders, defaultHeaders, cookies })`，优先级 **账号 Cookie < 默认请求头 < 任务请求头**；任务显式提供请求头（含空串）时不再回退默认头。任务头是文本时，客户端回显的脱敏占位符会被还原为默认头里的真实值（否则会把 `***` 发给站点）。不要在别处再写一套合并逻辑。
- **账号库**：`src/server/credentials-manager.ts` 持久化到 `<cacheDir>/accounts.json`（0600），对外只暴露 `AccountProfile`（含 Cookie 名称，不含值）。任务只保存 `accountId` 引用；结构化 Cookie（`M3u8DLOptions.cookies`）只存在于内存，**不落盘、不下发**。
- **账号选择策略**（唯一实现在 `CredentialsManager.resolve`，勿另写）：显式账号 id → 显式站点名的默认账号 → 按目标域名匹配站点的默认账号；站点内没有默认账号时取**最近更新**的账号（不依赖写入顺序）。每个站点最多一个默认账号，`setDefault` 设置新默认时自动清除同站点旧默认。
- **状态同步与巡检**：账号变更与巡检结果经 `wsSend('accounts', list)` 广播（脱敏列表）；`CredentialsManager.patrol()` 低频执行（Cookie 到期直接标记 `expired`，无需网络；即将到期或未校验的 B 站账号才重新校验，且有最小间隔保护）。任务侧用 `resolveWithWarnings` 取得账号与告警，账号缺失/过期必须进 `warnings`，不得静默匿名下载。
- **作用域**：账号 Cookie 按目标 URL 的域/路径/secure/过期匹配注入，**只用于解析与页面抓取，不注入媒体直链下载**（避免泄露给 CDN）。
- **脱敏**：安全头白名单（UA/Referer/Origin/Accept/Accept-Language/Accept-Encoding/Range）之外的请求头一律视为私密。`/api/config`、`/api/tasks`、WS 广播与订阅列表必须走 `redactHeaderText` / `sanitizeTaskItem({ redact: true })`；保存时占位符 `***` 或空值表示「保持原值」，显式删除的行才会被移除。日志同样不能打印请求头明文。
- **登录态来源**：账号库是唯一凭证源，导入方式只是不同的「写入来源」——粘贴文本、Electron 内置浏览器会话（`account:session-cookies`，**只读站点白名单内的域**）、yt-dlp `--cookies-from-browser`（仅 CLI 显式 `--from-browser`，必须带超时：macOS 钥匙串会挂住进程）、B 站扫码登录（服务端写库，**Cookie 不经过前端**）。新增来源时不要另起一套存储。
- **yt-dlp**：Cookie 一律写成 `0600` 的临时 Netscape 文件并用 `--cookies` 传入，**禁止** `--add-header Cookie:`（会暴露在进程列表且无作用域）。
- **降级要可感知**：未登录、账号权限不足导致的画质降级走 `warnings`（`VideoInfo.warnings` → `VideoParser.download` 合并进结果），不得静默。

### 视频解析（`src/video-parser/`）

`BaseParser` 提供静态 `success/error` 与默认 `parse(url, headers)`；实现有 `douyin-parser.ts`、`weibo-parser.ts`（需 cookie）、`pipixia-parser.ts`、`bilibili-parser.ts`、`ytdlp-parser.ts`。`VideoParser` 用静态注册表 `platforms`（hostname 去 `www.` 后 `includes` 匹配，兜底 `**`）分发。

解析器可通过 `headers` 拿到用户自定义请求头（CLI `-H` / WebUI Custom Header），`VideoParser.download()` 与 `formatOptions()` 都会把 `options.headers` 透传给 `parse()`——**cookie 必须靠这条链路传到解析器**，否则取不到高清地址。

- **yt-dlp 兜底**：未知平台、以及任一内置解析器失败时都会回落到 yt-dlp（`ytDlpPath` / `DS_YTDLP_PATH`）。yt-dlp 返回 `.m3u8` 时必须交回 `m3u8Download`，不能走 `fileDownload`。
- **外部解析器插件**：`VideoParser.registerPlugin()` / `VideoParser.loadPlugins()`，入口是 CLI `--parser-plugin` 与环境变量 `M3U8DL_PARSER_PLUGINS`；`unknown` 与 `**` 是保留的平台名。**服务端也必须加载插件**，否则 WebUI 提交的任务到不了外部解析器。
- **B 站列表**：`resolveListTarget()` 支持收藏夹、稍后再看、UP 主空间投稿列表（`space.bilibili.com/<mid>/video`）；空间投稿接口需要 WBI 签名与 `buvid3`/`dm_img_*` 风控参数，失败时要给出可读错误而不是裸 HTTP 412。`bilibiliPages` 选择器（`all` 或 `1,3-5`）对列表内每个视频分别生效。

#### B 站取流

- `wbi.ts`：WBI 签名。`nav` 接口取 `wbi_img` 的 img_key/sub_key → 64 位乱序表派生 mixin_key → 参数排序+过滤 `!'()*`+`wts` → MD5 得 `w_rid`。密钥有 1 小时缓存；B 站换密钥表时需同步更新 `MIXIN_KEY_ENC_TAB`。
- `api.ts`：`view`（标题/分P/UP 主，免签名）、`playurl`（取流）。取流三级降级：**有 cookie → WBI 接口 DASH（画质最高）→ 免登录老接口 + `try_look=1` 的 DASH（实测可达 1080P）→ `fnval=1` 的 durl 单文件**。
- DASH 流的 m4s 是**完整 MP4（ftyp/moov/mdat）**，不是 fMP4 分片，**不能喂给 `fmp4Merger`**。
- CDN 节点会随机分配且部分不可达：取流时保留 `backupUrl`，下载端逐个探测可用节点，优先标准 upos 节点（`*.bilivideo.com`）而非 mcdn 节点（`*.bilivideo.cn`）。
- CDN 有防盗链，**必须带 `Referer: https://www.bilibili.com`**（缺 Referer 返回 403）；直链约 120 分钟过期。

#### 音视频分离流合并（`src/lib/dash-download.ts`）

`dashDownload()` 处理 DASH 这类音视频分离的场景：并发 Range 分段下载视频流与音频流（`Range: bytes=0-0` 探测大小，CDN 常不支持 HEAD）→ `ffmpeg -c copy -movflags +faststart` 合并为 mp4。`VideoInfo.audioUrl` 存在时 `VideoParser.download()` 走此路径，否则走 `fileDownload`。

### 前端（`packages/frontend`）

Vite 输出到根 `client/`（`emptyOutDir:false`），dev 代理 `/api`、`/ws`(ws:true)、`/localplay`、`/local`、`/m3u8-capture.user.js` → `http://localhost:6600`。页面清单见 `src/router/index.ts`。

Pinia store 见 `src/stores/`。后端调用集中在 `src/utils/request.ts`（自动带 `authorization: localStorage.token` 与 `lang`）。WebSocket 在 `src/composables/useWebSocket.ts`，**模块级单例** `globalWs`，按 `type` 分发到 store；`1008` 触发 `PasswordDialog`。i18n 语言包 `src/i18n/locales/{zh-CN,en}.ts`，两层 key。

- **前端有独立的类型检查**：`pnpm -F @lzwme/m3u8-dl-frontend lint` 会跑 `vue-tsc --noEmit`。根 `biome lint` 只覆盖 `src/**/*.ts`，**改前端必须跑前端自己的 lint**，否则类型错误不会被 CI 发现。
- **PWA 需要安全上下文**：Service Worker 与安装提示只在 `https` 或 `localhost` 下可用。移动端二维码给的是局域网 `http://<LAN-IP>`，不是安全上下文，因此拿不到安装提示——UI 必须如实说明，不要显示点了没反应的按钮。

### 前后端类型契约（`src/types/contract.ts`）

服务端与 WebUI 的传输数据结构**只在此文件定义一次**，是唯一真相源。类型清单以该文件为准。

- 服务端：`download-server.ts` 直接引用；内部 `CacheItem` = `TaskItem` 去掉 `options`/`dlOptions` 后补上 `M3u8DLOptions` 版本，再加 `workPoll`、`current`。
- WebUI：`import type { ... } from '@lzwme/m3u8-dl/contract'`，由 `packages/frontend/tsconfig.json` 的 `paths` 与 `vite.config.ts` 的 `alias` 共同映射到该源文件（`frontend` 通过 devDependency `workspace:*` 声明依赖）。前端 `src/types/*` 只做 re-export 与本地派生字段扩展。

**不要用 `package.json` 的 `exports` 暴露该契约**：TS 不接受 `exports` 中 `types` 指向 `.ts` 源文件（只接受 `.d.ts`），会静默跳过 exports 并退化为查找 `<pkg>/contract.ts` 而失败。若将来契约需要对外发布，须改为指向 `cjs/types/contract.d.ts`（代价是前端需先 `build:cjs`）。

约束：**该文件禁止 import 后端实现模块**（`./m3u8.js`、`@lzwme/fe-utils`、`node:*`），否则 WebUI 侧无法解析这些类型。反向依赖是允许的：`M3u8DLProgressStats extends DownloadStats`，即公共字段在契约里定义，后端再把运行期必有的字段收紧为必填。

## 约定

- **失败与告警是两回事**：只有「下载本身失败」才写 `errmsg`（服务端据此把任务标为 `error`）。可选步骤失败——缺 ffmpeg 导致外挂音轨/字幕未合并、字幕未内嵌——必须走 `warnings` 通道（`utils.ts` 的 `addWarning`），否则 WebUI 会把已经成功的任务显示成失败。
- **国际化有两套且互相独立**：CLI/后端用 `src/lib/i18n.ts` 的 `t(key, lang, params)`（locale 在 `src/i18n/locales/`），WebUI 用 vue-i18n（`packages/frontend/src/i18n/locales/`）。**新增用户可见文案时两边都要加**，且中英文都要有。
- **同一业务规则只能有一份实现**：例如剧集编号由 `src/lib/episode-numbering.ts` 统一提供，CLI 批量下载与服务端 `/api/download` 共用；不要在两处各写一份再靠注释"保持一致"。
- Biome 是唯一 lint/format 工具，格式细节以 `biome.json` 为准，不要在本文件复述。
- 通用工具优先用 `@lzwme/fe-utils`（`download`、`Barrier`、`formatByteSize`）；HTTP 请求/重试/ffmpeg 探测在 `src/lib/utils.ts`（`request`、`getRetry`、`logger`、`isSupportFfmpeg`、`addWarning`）。新增 HTTP 调用请走 `utils.ts` 的统一封装，不要另起一套客户端。
- 代理通过 `global-agent` 接入（`src/lib/init-proxy.ts`，模式 `custom|system|disabled`）。

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
