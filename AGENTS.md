# AGENTS.md

本文件为 AI Agent 操作本仓库（`@lzwme/m3u8-dl`）提供指引。内容优先写**规则与实践**（稳定、必须遵守），而非逐步骤的内部快照——后者易随代码演进而失效。定位实现细节请用 CodeGraph。

## 常用命令

- **安装依赖**：`pnpm install`。必须用 pnpm（workspaces），锁文件已 gitignore。
- **开发**：`pnpm dev` — 并发运行 `dev:sdk`（`tsc -p tsconfig.cjs.json --watch`）、`dev:server`（`nodemon bin/m3u8dl.js server --debug`）、`dev:frontend`（Vite 5173）。前端 dev 将 `/api`、`/ws` 等代理到 6600，需先起后端。
- **编译 SDK**：`pnpm build:cjs` — `src/**` → `cjs/`（CommonJS + d.ts）。改 `src/` 后必须重编译，CLI 与前端代理都加载 `cjs/` 产物。
- **全量构建**：`pnpm build` = `clean` → `build:cjs` → `build:frontend` → `build:capture`。前端输出到根 `client/`，油猴脚本输出到 `client/m3u8-capture.user.js`。
- **检查/格式化**：`pnpm lint`（根包 Biome）、`pnpm lint:all`（根 + capture + frontend）、`pnpm format`、`pnpm fix`、`pnpm fix:all`。
- **清理/发布/文档**：`pnpm clean`（依赖 `flh`）、`pnpm release`（build + standard-version）、`pnpm doc`（typedoc → `docs/`）。
- **CLI 调试**：`node bin/m3u8dl.js <url> --debug`、`node bin/m3u8dl.js server -p 6600 -t <token>`、`node bin/m3u8dl.js search -u <采集站api>`。
- **测试**：无单测框架，`pnpm test` 实际等于 `lint:all`。`test/test-video-parser.ts` 是遗留手动脚本，未被 tsconfig include 且签名已失同步，需自行用 `tsx` 运行并修正。

## 架构

### Monorepo

根包是核心 SDK + CLI（`main: cjs/index.js`，bin `m3u8dl`）。`packages/*`：`frontend`（Vue 3 + Pinia + Router + vue-i18n + Tailwind v4 + Vite）、`m3u8-capture`（油猴脚本，IIFE 单文件）、`portal`（静态着陆页）、`m3u8dl-app`（Electron）、`m3u8dl-electrobun` 与 `ai-agent`（非活跃）。

关键约定：**根 `client/` 同时是前端产物目录和后端 Express 静态目录**（`express.static(resolve(__dirname,'../../client'))`），所以 `build:frontend` 之后后端才服务到新 UI。

### 编译布局

源码只有 `src/`，产物 `cjs/`（target ESNext、module Node16、strict 但 `strictNullChecks:false`），文件名一一对应。`tsconfig.cjs.json` 是唯一编译入口。因 module 为 Node16，**源码内相对 import 必须写 `.js` 扩展名**（如 `from '../types/m3u8.js'`），tsc 会映射到同名 `.ts`；写成 `.ts` 或无扩展名都会失败——最易踩的坑。

### 下载核心链路

`src/lib/m3u8-download.ts` 的 `m3u8Download(url, options)` 是主入口：`formatOptions` 规范化参数 → `parseM3U8`（基于 `m3u8-parser`，master 列表取 BANDWIDTH 最大子流，`ignoreSegments` 过滤）→ `WorkerPool`（`worker_threads`，worker 内 `ts-download.ts` 完成 AES-128 解密与**断点续传**：`existsSync(tsOut)` 即跳过）→ 失败分片延迟重投（上限 3 次）→ 全部完成后 `m3u8Convert` 合并（无 ffmpeg 时退化为顺序拼接 `.ts`）→ 按 `delCache` 删缓存。

- **合并策略可插拔**：`m3u8-convert.ts` 的 merger 注册表（`support`/`merge`/`priority`）按容器类型（`ts` | `fmp4`）选择策略；新增封装格式用 `registerMerger` 扩展，勿在下载器里写分支。
- **maxFailedRatio**：分片下载存在失败时不直接失败，而是产出 `.partial` 文件（保留缓存以便续传补片）。默认 `0` 表示必须全部分片成功；`0 < v <= 1` 为允许的失败率阈值。
- 边下边播：`lib/local-play.ts` 的 `toLocalM3u8` 用已落盘 ts 拼本地 m3u8，`localPlay` 起本地静态服务并跳转 `https://m3u8-player.lzw.me?url=...`。
- 批量入口 `src/m3u8-batch-download.ts`：按 `options.type` 分派 `parser`→`VideoParser.download`、`file`→`fileDownload`、`web`→`getM3u8Urls` 嗅探、默认→`m3u8Download`；空闲 worker 多时 `preDownLoad()` 预取下一集。
- 缓存布局：`<cacheDir>/<md5(url)>/` 下为 ts 片段、`info.json`、`ffconcat.txt`（成功后删）、`<urlMd5>.m3u8`；`<cacheDir>/` 根下为 `config.json`、`cache.json` 等服务端状态文件。

### ffmpeg

ffmpeg 是**可选组件**，按需获取，不随包发布（`packages/m3u8dl-app` 已移除 `ffmpeg-static` 依赖）。

- **生效路径**：`options.ffmpegPath`（下载/解析/DASH 合并三处均取 `options.ffmpegPath || 'ffmpeg'`）→ 系统 `ffmpeg` 命令名。
- **托管安装**：`src/lib/ffmpeg-manager.ts` 提供安装器——`getManagedFfmpegPath(cacheDir)` 返回 `~/.m3u8-dl/bin/ffmpeg[.exe]`，`downloadFfmpeg()` 流式下载 .gz 并解压，`getFfmpegStatus()` 按 **configured → managed → system** 顺序探测可用二进制。
- **新增 ffmpeg 相关能力时**：探测走 `isSupportFfmpeg`（`src/lib/utils.ts`，带缓存）；安装/改路径后必须 `clearFfmpegTestCache()`，否则进程内仍认为不可用。
- 不再依赖 `ffmpeg-static` 包；README/示例中也不得再引导用户使用它。

### 服务端（`src/server/download-server.ts`）

`DLServer` = Express 5 + `ws`，默认端口 6600，缓存目录 `~/.m3u8-dl/cache`。

- **路由与广播**：所有 REST 路由集中在 `initRouters()`（`/healthcheck`、`/api/config`、`/api/tasks`、`/api/queue/*`、`/api/download|pause|resume|delete|rename|getM3u8Urls`、`/localplay/*`、`/api/ffmpeg/*`）。新增下载以外的能力时，路由加在 `initRouters()`，需要主动推送的状态经 `wsSend(type, data)` 广播；WS 鉴权失败 `close(1008)`。
- **鉴权与文件访问**：token 比对 `md5(token).slice(0,8)`；`limitFileAccess` 限制 `/localplay` 仅可读 cacheDir/saveDir。
- **持久化**：`config.json`（`webOptions` + `dlOptions`，载入时 `assign` 合并）与 `cache.json`（`[url, CacheItem][]`，`resume→pause`，防抖 1s 落盘，`immediate` 跳过窗口）。并发上限 `webOptions.maxDownloads`。
- **环境变量**：在 `DLServer.options` 与 `cfg.dlOptions`/`cfg.webOptions` 的默认值中读取（如 `DS_PORT`、`DS_SECRET`、`DS_SAVE_DIR`、`DS_CACHE_DIR`、`DS_CACHE_RETENTION_DAYS`、`DS_FFMPEG_PATH`、`DS_FFMPEG_MIRROR_PREFIX`、`DS_DEBUG`、`DS_PROXY_*`、`DS_LIMTE_FILE_ACCESS`——注意 `LIMTE` 为原样拼写）。新增环境变量时同步在此登记。

### CLI（`src/cli.ts`）

commander v12。主命令收多个 url → `m3u8BatchDownload`；子命令 `server`、`search|s`（`lib/video-search.ts` + `lib/search-api/`，enquirer 交互）、`info`（打印 `VideoParser.parse` 结果）。`getOptions()` 统一处理 `--lang`、`--debug/--silent`。

### 视频解析（`src/video-parser/`）

`BaseParser` 提供静态 `success/error` 与默认 `parse(url, headers)`；实现有 `douyin-parser.ts`、`weibo-parser.ts`（需 cookie）、`pipixia-parser.ts`、`bilibili-parser.ts`。`VideoParser` 用静态注册表 `platforms`（hostname 去 `www.` 后 `includes` 匹配，兜底 `**`）分发，`download()` 得直链后走 `fileDownload`；存在 `audioUrl` 时走 `dashDownload`。

解析器可通过 `headers` 拿到用户自定义请求头（CLI `-H` / WebUI Custom Header），`VideoParser.download()` 与 `formatOptions()` 都会把 `options.headers` 透传给 `parse()`——**cookie 必须靠这条链路传到解析器**，否则取不到高清地址。

#### B 站解析（`src/video-parser/parsers/bilibili/`）

- `wbi.ts`：WBI 签名。`nav` 接口取 `wbi_img` 的 img_key/sub_key → 64 位乱序表派生 mixin_key → 参数排序+过滤 `!'()*`+`wts` → MD5 得 `w_rid`。密钥有 1 小时缓存；B 站换密钥表时需同步更新 `MIXIN_KEY_ENC_TAB`。
- `api.ts`：`view`（标题/分P/UP 主，免签名）、`playurl`（取流）。取流三级降级：**有 cookie → WBI 接口 DASH（画质最高）→ 免登录老接口 + `try_look=1` 的 DASH（实测可达 1080P）→ `fnval=1` 的 durl 单文件**。
- DASH 流的 m4s 是**完整 MP4（ftyp/moov/mdat）**，不是 fMP4 分片，**不能喂给 `fmp4Merger`**。
- CDN 节点会随机分配且部分不可达：取流时保留 `backupUrl`，下载端逐个探测可用节点，优先标准 upos 节点（`*.bilivideo.com`）而非 mcdn 节点（`*.bilivideo.cn`）。
- CDN 有防盗链，**必须带 `Referer: https://www.bilibili.com`**（缺 Referer 返回 403）；直链约 120 分钟过期。

#### 音视频分离流合并（`src/lib/dash-download.ts`）

`dashDownload()` 处理 DASH 这类音视频分离的场景：并发 Range 分段下载视频流与音频流（`Range: bytes=0-0` 探测大小，CDN 常不支持 HEAD）→ `ffmpeg -c copy -movflags +faststart` 合并为 mp4。`VideoInfo.audioUrl` 存在时 `VideoParser.download()` 走此路径，否则走 `fileDownload`。

### 前端（`packages/frontend`）

Vite 输出到根 `client/`（`emptyOutDir:false`），dev 代理 `/api`、`/ws`(ws:true)、`/localplay`、`/local`、`/m3u8-capture.user.js` → `http://localhost:6600`。路由 5 页：`/page/download`、`web-browser`、`completed`、`config`、`about`。

Pinia：`config`、`tasks`、`server`、`ffmpeg`、`favorites`（纯 localStorage，未从 `stores/index.ts` 导出）。后端调用集中在 `src/utils/request.ts`（自动带 `authorization: localStorage.token` 与 `lang`）。WebSocket 在 `src/composables/useWebSocket.ts`，**模块级单例** `globalWs`，按 `type` 分发到 store；`1008` 触发 `PasswordDialog`。i18n 语言包 `src/i18n/locales/{zh-CN,en}.ts`，两层 key。

### 前后端类型契约（`src/types/contract.ts`）

服务端与 WebUI 的传输数据结构（`TaskItem`、`TaskStatus`、`TaskOptions`、`DownloadStats`、`QueueStatus`、`ServerInfo`、`ServerConfig`、`FfmpegSource`、`FfmpegStatus`、`FfmpegProgress`、`ApiResponse`）**只在此文件定义一次**，是唯一真相源：

- 服务端：`download-server.ts` 直接引用；内部 `CacheItem` = `TaskItem` 去掉 `options`/`dlOptions` 后补上 `M3u8DLOptions` 版本，再加 `workPoll`、`current`。
- WebUI：`import type { ... } from '@lzwme/m3u8-dl/contract'`，由 `packages/frontend/tsconfig.json` 的 `paths` 与 `vite.config.ts` 的 `alias` 共同映射到该源文件（`frontend` 通过 devDependency `workspace:*` 声明依赖）。前端 `src/types/*` 只做 re-export 与本地派生字段扩展（`DownloadTask.showName`、`ServerInfo.newVersion`）。

**不要用 `package.json` 的 `exports` 暴露该契约**：TS 不接受 `exports` 中 `types` 指向 `.ts` 源文件（只接受 `.d.ts`），会静默跳过 exports 并退化为查找 `<pkg>/contract.ts` 而失败。若将来契约需要对外发布，须改为指向 `cjs/types/contract.d.ts`（代价是前端需先 `build:cjs`）。

约束：**该文件禁止 import 后端实现模块**（`./m3u8.js`、`@lzwme/fe-utils`、`node:*`），否则 WebUI 侧无法解析这些类型。反向依赖是允许的：`M3u8DLProgressStats extends DownloadStats`，即公共字段在契约里定义，后端再把运行期必有的字段收紧为必填。

## 约定

- Biome 是唯一 lint/format 工具（根 `biome.json` 只 lint `src/**/*.ts`；`frontend`、`m3u8-capture` 各有配置）。`flh` 仍存在于 `lint:flh`/`clean`，但 `pnpm lint` 走 Biome。
- 格式：单引号、分号、2 空格、行宽 140、LF、导入自动排序。
- 国际化有两套且互相独立：CLI/后端用 `src/lib/i18n.ts` 的 `t(key, params)`（locale 在 `src/i18n/locales/`），WebUI 用 vue-i18n；新增文案两边都要加。
- 通用工具优先用 `@lzwme/fe-utils`（`download`、`Barrier`、`formatByteSize`）；HTTP 请求/重试/ffmpeg 探测在 `src/lib/utils.ts`（`request`、`getRetry`、`logger`、`findFreePort`、`isSupportFfmpeg`）。
- 代理通过 `global-agent` 接入（`src/lib/init-proxy.ts`，模式 `custom|system|disabled`）。
- 本文件避免罗列逐条路由、环境变量、逐步骤内部流程；这些以代码为准，用 CodeGraph 定位。规则/约定/易踩的坑才写在这里。

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
