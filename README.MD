[![@lzwme/m3u8-dl](https://nodei.co/npm/@lzwme/m3u8-dl.png)][npm-url]

# @lzwme/m3u8-dl

[![NPM version][npm-badge]][npm-url]
[![node version][node-badge]][node-url]
![license MIT](https://img.shields.io/github/license/lzwme/m3u8-dl)

[![build status](https://github.com/lzwme/m3u8-dl/actions/workflows/node-ci.yml/badge.svg)](https://github.com/lzwme/m3u8-dl/actions/workflows/node-ci.yml)
[![npm download][download-badge]][download-url]
[![GitHub issues][issues-badge]][issues-url]
[![GitHub forks][forks-badge]][forks-url]
[![GitHub stars][stars-badge]][stars-url]

> **语言**: [English](README.en.md) | [中文简体](README.md)

一个免费开源功能强大的 m3u8/HLS 视频批量下载与录制工具，支持多线程下载、HLS 直播录制、清晰度/音轨/字幕选择、边下边播、WebUI 管理与订阅追更、多平台视频解析（含 yt-dlp 通用兜底）等。支持 CLI 命令行、浏览器、PC 客户端、Docker 部署以及 Node.js API 调用等多种使用方式。

## ✨ 功能特性

### 🚀 核心下载功能

- **多线程下载**：采用线程池模式，支持自定义线程数，大幅提升下载速度
- **边下边播模式**：支持使用已下载的 ts 缓存文件在线播放，无需等待完整下载
- **批量下载**：支持指定多个 m3u8 地址批量下载，支持文本文件批量导入
- **缓存续传**：下载失败会保留缓存，重试时只下载失败的片段，节省带宽和时间
- **AES 加密支持**：自动识别并解密常见的 AES-128 加密视频流
- **多容器支持**：同时支持 MPEG-TS 分片与 fMP4(m4s) 分片，自动识别容器类型并选择对应的合并策略
- **EXT-X-MAP 支持**：自动下载 `EXT-X-MAP` 声明的初始化段(ftyp+moov)，解决 fMP4(m4s) 分片无法解码与合并的问题
- **格式转换**：自动将下载的 ts/m4s 片段合并转换为 mp4 格式（推荐安装 [ffmpeg](https://ffmpeg.org/download.html)；fMP4 在无 ffmpeg 时也可直接拼接为可播放的 mp4）
- **多格式支持**：支持下载 mp4、mkv 等格式的视频文件
- **片段过滤**：支持忽略指定时间段的视频片段（如跳过片头片尾）
- **HLS 直播录制**：支持按直播模式持续录制 HLS 流为 fragmented MP4，可指定录制时长（0 表示直到手动停止或直播结束），暂停任务即保存已录制内容（需要 ffmpeg）
- **清晰度与音轨/字幕**：支持 HLS 清晰度选择、外挂音轨选择与字幕下载；字幕默认保存为同名 WebVTT，也可内嵌到 MP4
- **全链路限速**：支持按任务设置平均下载速度上限（如 `500K`、`2M`），避免下载占满带宽
- **多下载后端**：普通文件下载支持在**内置下载器**与 **aria2 RPC** 之间切换，任务进度、限速与请求头同步到 aria2
- **失败分片容忍**：默认要求全部分片成功；可通过 `--max-failed-ratio` 允许一定失败比例并输出 `.partial` 文件，保留缓存便于续传补片
- **媒体库归集**：支持剧集命名模板（季/集号自动递增），下载成功后可按需生成 Kodi 兼容的 NFO 元数据文件

### 🌐 WebUI 下载管理

- **现代化界面**：基于 Vue 3 + TypeScript 构建的现代化 Web 界面，支持亮/暗主题
- **实时进度**：通过 WebSocket 实时显示下载进度和状态
- **任务管理**：支持暂停、恢复、删除下载任务，支持批量操作
- **下载中心**：集中管理所有下载任务，支持搜索和筛选
- **订阅追更**：按播放页定时扫描（自定义扫描间隔与子页面过滤规则），自动把新发现的视频加入下载队列，支持启用/停用与立即扫描
- **采集站聚合搜索**：可配置多个采集站 API，同时搜索并聚合结果，选择剧集后批量下载
- **媒体库配置**：在新建任务界面配置剧集名称、季/集号、命名模板与 NFO 元数据
- **任务通知**：下载成功或失败后可通过 Webhook、Bark、Telegram、飞书机器人、企业微信机器人推送消息
- **磁盘与缓存管理**：查看分片缓存与磁盘用量，按保留天数自动/手动清理过期缓存（不会删除已合并的视频）
- **PWA 与移动访问**：支持 PWA 安装（需 HTTPS 或 localhost 等安全上下文）及二维码移动端访问 WebUI
- **配置管理**：可视化配置下载参数（线程数、保存目录、aria2、yt-dlp 路径等）
- **访问控制**：支持设置访问密码（token）保护服务

![](examples/img/m3u8dl-webui-new.jpg)

### 🎬 视频解析功能

- **多平台支持**：支持抖音、微博、皮皮虾、哔哩哔哩（B 站）等平台的视频分享链接解析
- **yt-dlp 通用兜底**：未知平台或内置解析器失败时自动回落到 [yt-dlp](https://github.com/yt-dlp/yt-dlp)；支持清晰度选择与 DASH 音视频分离流自动合并（需自行安装 yt-dlp，Docker 镜像已内置）
- **无水印下载**：自动提取无水印视频地址并下载
- **B 站高画质**：自动合并 DASH 音视频双流，输出 H.264/AAC 的 mp4（无需登录）
- **B 站列表批量下载**：支持多 P、收藏夹、稍后再看与 UP 主空间投稿列表，可通过分 P 范围（如 `all`、`1,3-5`）控制下载范围
- **直链过期自动刷新**：解析得到的直链失效（如 403/过期）时自动回源重新解析获取新地址
- **外部解析器插件**：支持通过本地模块或 npm 包加载自定义解析器，扩展更多视频平台（`--parser-plugin` / `M3U8DL_PARSER_PLUGINS`）
- **智能识别**：自动识别视频平台并选择合适的解析器

### 🔍 m3u8 地址智能提取功能

- **网页提取**：支持从视频播放页面自动提取 m3u8 地址（WebUI 新建下载页或 API `getM3u8Urls`）
- **深度搜索**：支持多层级页面搜索，自动发现视频链接
- **批量提取**：一次提取多个视频链接，支持批量下载

![](./examples/img/m3u8dl-web-browser.jpg)

### 🎯 浏览器油猴脚本抓取器

- **自动抓取**：自动拦截和抓取网页中的 m3u8 和 mp4 视频链接
- **实时监控**：监控网络请求（XMLHttpRequest、fetch、Performance API），自动发现视频链接
- **智能识别**：自动识别视频类型（M3U8/MP4），并提取视频名称
- **一键跳转**：支持一键跳转到 M3U8-DL WebUI 进行下载
- **灵活配置**：支持配置排除网址规则，避免在特定页面抓取
- **拖拽面板**：支持拖拽移动面板位置，自动保存位置
- **链接管理**：支持复制链接、清空列表等操作

> 这是一个 Violentmonkey/Tampermonkey/Greasemonkey 用户脚本，可在浏览器中自动抓取视频链接，配合 M3U8-DL WebUI 使用，实现无缝下载体验。

### 📺 视频搜索功能

- **采集站支持**：支持标准采集站 API，通过命令行交互搜索和下载；WebUI 支持配置多个采集站并聚合搜索结果、选集批量下载
- **缓存机制**：自动缓存搜索历史，支持继续未完成的下载

![](./examples/img/m3u8dl-search-demo.png)

### ▶️ 视频播放

- **内置播放器**：WebUI、桌面客户端均内置轻量级视频播放器，可直接在线播放已下载的或下载中的视频，无需等待全部完成。
- **边下边播**：支持 ts 缓存片段自动拼接，边下载边可播放，实现“即下即看”体验。
- **多格式支持**：播放器支持 mp4、ts 等主流视频格式播放，并可拖动、倍速、全屏、画中画等操作。
- **历史记录**：自动记录播放进度，可断点续播，方便长视频追剧。

> 无需依赖第三方播放器，即可在浏览器或客户端内直接观看下载内容，提升使用便捷性。

![](./examples/img/m3u8dl-video-play.jpg)

### 💻 多种使用方式

- **命令行工具**：提供完整的 CLI 命令，支持各种参数配置
- **Node.js API**：提供编程接口，方便集成到其他项目
- **Web 服务**：支持启动为 Web 服务，通过浏览器管理下载
- **Docker 部署**：提供多架构 Docker 镜像（内置 ffmpeg 与 yt-dlp），一键部署到服务器
- **Electron 桌面应用**：支持打包为桌面应用，包含内置浏览器功能

### 🌍 国际化支持

- 支持中文和英文多语言
- 命令行和 WebUI 均支持语言切换

## 📦 安装

**方式一：使用 Node.js 全局安装**

作为 CLI 命令行工具使用。

```bash
npm i -g @lzwme/m3u8-dl
m3u8dl -h
```

或者使用 `npx` 直接运行：

```bash
npx @lzwme/m3u8-dl -h
```

**方式二：桌面应用下载**

安装为电脑客户端使用。使用难度低，适合大多数普通用户，并且有内置浏览器自动提取视频地址的增强功能。可访问如下地址之一下载最新版本：

- [https://m3u8-player.lzw.me/download.html](https://m3u8-player.lzw.me/download.html)
- [https://github.com/lzwme/m3u8-dl/releases](https://github.com/lzwme/m3u8-dl/releases)

## 📖 使用指南

> **提示**：`ffmpeg` 为可选组件——未安装时不影响基础分片下载，但格式封装、DASH 音视频合并、直播录制、字幕内嵌等能力会受限（相关可选步骤失败只会记录告警）。可通过 `--ffmpeg-path` 指定路径，WebUI 也支持按需下载托管版本。
> 使用 yt-dlp 兜底解析时需安装 [yt-dlp](https://github.com/yt-dlp/yt-dlp)（Docker 镜像已内置），可通过 `--ytdlp-path` 指定路径。

### 分片容器类型与合并策略

HLS 的分片并非只有 `.ts` 一种容器。程序会自动识别容器类型，并选择对应的合并策略：

| 容器类型 | 典型分片 | 合并策略 | 无 ffmpeg 时 |
| --- | --- | --- | --- |
| `fmp4` | `.m4s` / `.mp4`（播放列表含 `EXT-X-MAP`） | 先拼接初始化段(`ftyp`+`moov`)与全部分片，再用 ffmpeg 无损重新封装为标准 mp4(`-c copy -movflags +faststart`) | 直接输出拼接产物(fragmented MP4)，一般可正常播放 |
| `ts` | `.ts` / `.m2ts` | ffmpeg `concat` 解复用器封装为 mp4 | 二进制拼接为 `.ts` |

关于 `EXT-X-MAP`：

- fMP4 分片只有 `moof`+`mdat`，编解码参数(`ftyp`+`moov`)全部位于 `EXT-X-MAP` 声明的初始化段中；
- 缺少初始化段时，所有分片都无法被解码，合并也会失败（表现为 ffmpeg 报 `Invalid data found when processing input`）；
- 程序在解析播放列表时会自动下载初始化段，并在合并时自动前置拼接；
- 边下边播生成的本地播放列表也会写入 `#EXT-X-MAP`，保证浏览器侧可正常解码播放。

此外，也完整支持 `EXT-X-BYTERANGE` 字节区间寻址的播放列表（多个分片共用同一个文件，仅通过字节区间区分），
避免每个分片都重复下载整个媒体文件的巨大浪费。

### 作为 CLI 命令行工具使用

查看所有可用命令和选项：

```bash
m3u8dl --help
```

#### 基础下载

```bash
# 下载单个 m3u8 文件
m3u8dl https://example.com/video.m3u8

# 指定文件名和保存目录
m3u8dl https://example.com/video.m3u8 --filename "我的视频" --save-dir "./downloads"

# 启用边下边播模式
m3u8dl https://example.com/video.m3u8 --play

# 设置线程数（默认 CPU 核数 * 2）
m3u8dl https://example.com/video.m3u8 --thread-num 8

# 限制单任务平均下载速度（如 500K、2M）
m3u8dl https://example.com/video.m3u8 --max-speed 2M

# 不转换为 mp4（仅下载 ts 片段）
m3u8dl https://example.com/video.m3u8 --no-convert

# 忽略指定时间片段（如跳过前 30 秒和最后 60 秒）
m3u8dl https://example.com/video.m3u8 --ignore-segments "0-30,END-60"
```

#### 直播录制与字幕/音轨

```bash
# 录制 HLS 直播为 fragmented MP4（需要 ffmpeg；0 表示直到手动停止或直播结束）
m3u8dl "https://example.com/live.m3u8" --live --live-duration 3600

# 选择清晰度（best、worst、1080、720 或具体 BANDWIDTH）
m3u8dl "https://example.com/master.m3u8" --quality 1080

# 选择外挂音轨（名称、语言或 groupId:name；none 表示禁用）
m3u8dl "https://example.com/master.m3u8" --audio-track zh

# 下载字幕（不指定 --embed-subtitle 时保存为同名 WebVTT 文件）
m3u8dl "https://example.com/master.m3u8" --subtitle default --embed-subtitle
```

#### 批量下载

**方式一：命令行参数**

```bash
# 下载多个文件，使用 | 分隔文件名和 URL
m3u8dl "第1集|https://example.com/ep1.m3u8" "第2集|https://example.com/ep2.m3u8" --filename "剧集名称"
```

**方式二：文本文件批量导入**

创建 `剧集列表.txt` 文件，格式如下（使用 `$` 分隔文件名和 URL）：

```txt
第1集$https://example.com/ep1.m3u8
第2集$https://example.com/ep2.m3u8
第3集$https://example.com/ep3.m3u8
```

然后执行：

```bash
m3u8dl 剧集列表.txt --filename "剧集名称"
```

#### 剧集归集与 NFO 元数据

```bash
# 按剧名归集，批量下载时集号自动递增，并生成 Kodi NFO 元数据
m3u8dl "第1集|https://example.com/ep1.m3u8" "第2集|https://example.com/ep2.m3u8" \
  --series "剧集名称" --season 1 --episode 1 --nfo

# 自定义媒体库命名模板：支持 {series}、{season:02}、{episode:02}、{title}、{year}、{author}
m3u8dl "https://example.com/ep1.m3u8" --series "剧集名称" --name-template "{series}/Season {season:02}/{series} - S{season:02}E{episode:02}"
```

#### 视频解析下载

支持抖音、微博、皮皮虾、B 站等平台的分享链接；未知平台或内置解析失败时会自动尝试 yt-dlp 兜底：

```bash
# 抖音视频分享链接
m3u8dl "https://v.douyin.com/xxxxx/" --type parser

# 微博视频分享链接（Cookie 等可通过 -H 传入）
m3u8dl "https://weibo.com/xxxxx" --type parser

# B 站视频（支持 BV 号、b23.tv 短链、多 P 视频）
m3u8dl "https://www.bilibili.com/video/BV1x411c7mD" --type parser
m3u8dl "https://b23.tv/xxxxx" --type parser

# 查看解析结果
m3u8dl info "https://www.bilibili.com/video/BV1x411c7mD"

# B 站分 P 与账号列表批量下载（all 或 1,3-5；收藏夹/稍后再看/UP 主空间投稿列表需在请求头中提供 Cookie）
m3u8dl "https://www.bilibili.com/video/BV1x411c7mD" --type parser --bilibili-pages all
m3u8dl "https://space.bilibili.com/<mid>/video" --type parser --bilibili-pages 1-10

# 未知平台或内置解析失败时使用 yt-dlp 兜底，并指定清晰度
m3u8dl "https://example.com/video/123" --type parser --quality 1080 --ytdlp-path /usr/local/bin/yt-dlp

# 加载外部解析器插件（本地模块路径或 npm 包名，多个用空格分隔）
m3u8dl "https://example.com/video/123" --type parser --parser-plugin ./my-parser.js
```

> B 站在未登录状态下最高可取到 1080P；若在配置中提供 B 站 Cookie（SESSDATA），可获取更高画质及会员内容。
> 音视频双流（DASH）会自动合并为 mp4，需要系统中存在 `ffmpeg`。
> 解析得到的直链过期时会自动回源刷新；也可通过环境变量 `M3U8DL_PARSER_PLUGINS` 为服务端加载解析器插件。

#### 普通文件下载与 aria2 RPC

```bash
# 使用内置下载器下载普通文件（mp4/mkv 等）
m3u8dl "https://example.com/video.mp4" --type file

# 切换为 aria2 RPC 后端（需先启动 aria2 并启用 RPC）
m3u8dl "https://example.com/video.mp4" --type file \
  --download-backend aria2 \
  --aria2-rpc-url http://127.0.0.1:6800/jsonrpc \
  --aria2-secret your-aria2-secret
```

#### 从网页提取 m3u8 地址

在 WebUI「新建下载」中输入播放页地址并点击「提取」，即可自动提取页面中的 m3u8/mp4 地址；「订阅追更」也会定时使用相同能力扫描播放页/列表页。编程调用方式见下方 API 示例：

```ts
const urls = await getM3u8Urls({
  url: 'https://example.com/play/12345',
  headers: { 'User-Agent': 'Mozilla/5.0...' },
  deep: 2, // 搜索深度
});
```

#### 视频搜索下载

```bash
# 查看搜索命令帮助
m3u8dl search --help

# 指定采集站 API 并搜索下载（会缓存 API 地址）
m3u8dl search -u https://api.example.com/provide/vod/

# 直接搜索关键词
m3u8dl search "关键词" -u https://api.example.com/provide/vod/
```

> **声明**：以上仅作示例，请自行搜索查找可用的采集站 API。本工具仅用作技术研究学习，不提供任何具体资源类信息。

#### 常用命令行选项

| 选项 | 说明 |
|------|------|
| `-f, --filename <name>` | 指定文件名（默认取 URL 的 md5；多个 URL 时会追加序号） |
| `-n, --thread-num <number>` | 设置下载线程数（默认 CPU 核数 * 2） |
| `--max-speed <speed>` | 单任务平均下载速度上限，支持字节数或 `K`/`M`/`G`，如 `500K`、`2M` |
| `-p, --play` | 启用边下边播模式 |
| `-T, --type <type>` | 下载类型：`m3u8`、`file`、`parser`（默认自动识别） |
| `-C, --cache-dir <dirpath>` | 指定缓存目录 |
| `-S, --save-dir <dirpath>` | 指定保存目录 |
| `--no-convert` | 不合并转换为 mp4 |
| `--no-del-cache` | 下载完成后不删除缓存 |
| `--force` / `-F` | 强制模式：文件已存在时仍继续下载和生成 |
| `--max-failed-ratio <ratio>` | 允许的失败分片比例（0-1，默认 0 表示必须全部分片成功） |
| `--no-progress` | 不打印进度信息 |
| `--quality <quality>` | HLS 清晰度：`best`、`worst`、`1080`、`720` 或具体 `BANDWIDTH` |
| `--audio-track <name>` | HLS 外挂音轨：名称、语言或 `groupId:name`；`none` 表示禁用 |
| `--subtitle <name>` | HLS 字幕轨：`default`、名称、语言或 `groupId:name` |
| `--embed-subtitle` | 将字幕内嵌到 MP4（不设置时保存为同名 WebVTT 文件） |
| `--live` | 按 HLS 直播模式持续录制为 fragmented MP4（需要 ffmpeg） |
| `--live-duration <seconds>` | 直播录制时长（秒），`0` 表示直到手动停止或直播结束 |
| `--series <name>` | 剧集名称；设置后按剧名归集，批量下载时集号自动递增 |
| `--season <number>` | 季号（默认 1） |
| `--episode <number>` | 起始集号（默认 1） |
| `--episode-title <title>` | 单集标题，用于命名模板与 NFO |
| `--name-template <template>` | 命名模板，支持 `{series}`、`{season:02}`、`{episode:02}`、`{title}`、`{year}`、`{author}` |
| `--nfo` | 下载成功后生成同名 Kodi NFO 元数据文件 |
| `--plot <text>` / `--year <year>` / `--cover <url>` / `--author <name>` | 补充写入 NFO 的元数据 |
| `--ffmpeg-path <path>` | 指定 ffmpeg 路径（默认使用 PATH 中的 ffmpeg） |
| `--ytdlp-path <path>` | 指定 yt-dlp 路径，用于未知平台及内置解析失败时兜底 |
| `--bilibili-pages <pages>` | B 站分 P/列表范围：`all` 或 `1,3-5` |
| `--download-backend <backend>` | 普通文件下载后端：`builtin`（默认）或 `aria2` |
| `--aria2-rpc-url <url>` | aria2 JSON-RPC 地址（默认 `http://127.0.0.1:6800/jsonrpc`） |
| `--aria2-secret <secret>` | aria2 RPC 密钥 |
| `--parser-plugin <paths...>` | 加载外部解析器插件（本地模块路径或 npm 包名，多个用空格分隔） |
| `-H, --headers <headers>` | 设置请求头（JSON 或每行 `Key: Value` 格式） |
| `-I, --ignore-segments <time>` | 忽略指定时间片段，如 `0-10,20-30` |
| `--debug` / `--silent` | 启用调试模式 / 静默模式 |
| `--lang <lang>` | 设置语言（`zh-CN`/`en`） |

### WebUI 下载管理

启动 Web 服务，通过浏览器管理下载任务：

```bash
# 启动服务（默认端口 6600）
m3u8dl server

# 指定端口和访问密码
m3u8dl server -p 8080 -t "your-secret-token"
```

启动后，在浏览器中访问 `http://localhost:6600` 即可使用 WebUI。

**WebUI 主要功能：**

- 📥 创建下载任务（支持 m3u8 链接、mp4 普通文件、抖音/微博/皮皮虾/B 站分享链接、未知平台 yt-dlp 兜底解析及网页提取）
- 🎬 直播录制、清晰度/音轨/字幕选择、剧集归集与 NFO 元数据配置
- 📊 实时查看下载进度和速度
- ⏸️ 暂停/恢复/删除下载任务，支持批量操作与清空队列
- 🔍 搜索和筛选任务
- 📁 查看已完成的下载与媒体库
- 📡 播放页订阅追更：定时扫描播放页，自动将新发现的视频加入下载队列
- 🧩 采集站聚合搜索：管理多个采集站 API，搜索并选集批量下载
- 🔔 任务通知：支持 Webhook、Bark、Telegram、飞书机器人、企业微信机器人
- 💾 磁盘与缓存管理：查看用量，按保留天数清理过期分片缓存
- 📱 支持 PWA 与移动端二维码访问（PWA 安装需 HTTPS 或 localhost 等安全上下文）
- ⚙️ 配置管理：可视化配置下载参数（线程数、保存目录、aria2、yt-dlp 路径、通知等）
- 🌗 亮/暗主题与中英文界面

**环境变量配置：**

```bash
# 设置端口
export DS_PORT=6600

# 设置访问密码。留空则不鉴权，此时务必不要开放局域网访问
export DS_SECRET=your-secret-token

# 监听地址。默认 127.0.0.1 仅本机；局域网访问设为 0.0.0.0
export DS_HOST=0.0.0.0

# 统一基础目录，默认 ~/.m3u8-dl。其下派生 cache/、bin/、log/
export DS_BASE_DIR=/data/m3u8-dl

# 设置保存目录（下载成品）
export DS_SAVE_DIR=./downloads

# 设置缓存目录（分片、config.json、cache.json），默认 $DS_BASE_DIR/cache
export DS_CACHE_DIR=./cache

# 设置日志目录，默认 $DS_BASE_DIR/log；日志保留天数见 DS_LOG_RETENTION_DAYS
export DS_LOG_DIR=./log
export DS_LOG_RETENTION_DAYS=7

# 设置 ffmpeg 路径
export DS_FFMPEG_PATH=/usr/local/bin/ffmpeg

# 设置 yt-dlp 路径（未知平台及解析失败兜底）
export DS_YTDLP_PATH=/usr/local/bin/yt-dlp

# 普通文件下载切换为 aria2 RPC
export DS_DOWNLOAD_BACKEND=aria2
export DS_ARIA2_RPC_URL=http://127.0.0.1:6800/jsonrpc
export DS_ARIA2_SECRET=your-aria2-secret

# 过期缓存保留天数（0 表示关闭自动清理）
export DS_CACHE_RETENTION_DAYS=7

# 任务终态通知示例：Webhook（事件可选 all / success / error）
export DS_NOTIFY_TYPE=webhook
export DS_NOTIFY_EVENTS=all
export DS_NOTIFY_WEBHOOK_URL=https://example.com/webhook

# 启用调试模式
export DS_DEBUG=1

# 文件访问自 1.15 起始终限制在下载与缓存目录内，此变量已失效（保留仅为兼容旧配置）
export DS_LIMTE_FILE_ACCESS=1
```

> 通知渠道还支持 `bark`、`telegram`、`feishu`、`wecom`，对应的 `DS_NOTIFY_*` 变量及多数配置项也可在 WebUI 设置页中完成配置。

### 以 Node.js API 形式集成调用

在您的项目中调用相关 API。代码示例：

```ts
import { m3u8Download, m3u8BatchDownload, VideoParser, getM3u8Urls } from '@lzwme/m3u8-dl';

// 示例 1：单文件下载
const result = await m3u8Download('https://example.com/video.m3u8', {
  filename: '我的视频',
  saveDir: './downloads',
  threadNum: 8,
  debug: true,
});

if (result.errmsg) {
  console.error('下载失败：', result.errmsg);
} else {
  console.log('下载成功：', result.filepath);
}

// 示例 2：批量下载
const fileList = [
  '第1集$https://example.com/ep1.m3u8',
  '第2集$https://example.com/ep2.m3u8',
];
await m3u8BatchDownload(fileList, {
  filename: '剧集名称',
  threadNum: 4,
});

// 示例 3：视频解析下载（抖音、微博、B 站等）
const parser = new VideoParser();
const parseResult = await parser.parse('https://v.douyin.com/xxxxx/');
if (parseResult.data) {
  console.log('视频标题：', parseResult.data.title);
  console.log('视频地址：', parseResult.data.url);

  // 下载视频
  await parser.download('https://v.douyin.com/xxxxx/', {
    filename: parseResult.data.title,
  });
}

// 示例 4：从网页提取 m3u8 地址
const urls = await getM3u8Urls({
  url: 'https://example.com/play/12345',
  headers: {
    'User-Agent': 'Mozilla/5.0...',
  },
  deep: 2, // 搜索深度
});
console.log('提取到的地址：', Array.from(urls.keys()));

// 示例 5：直播录制，并按需指定 ffmpeg 路径
await m3u8Download('https://example.com/live.m3u8', {
  filename: '直播录制',
  live: true, // 直播模式录制为 fragmented MP4（需要 ffmpeg）
  liveDuration: 3600, // 秒；0 表示直到手动停止或直播结束
  ffmpegPath: '/usr/local/bin/ffmpeg', // 未指定时使用 PATH 中的 ffmpeg
});

// 示例 5.1：字幕/音轨、限速与 aria2 下载后端等选项均可通过参数传入
await m3u8Download('https://example.com/master.m3u8', {
  filename: '带字幕视频',
  quality: 1080,
  audioTrack: 'zh',
  subtitle: 'default',
  embedSubtitle: true, // 省略时保存同名 WebVTT
  maxSpeed: '2M',
  saveDir: './downloads',
});

// 示例 5.2：加载外部解析器插件（也可通过环境变量 M3U8DL_PARSER_PLUGINS 加载）
await VideoParser.loadPlugins(['./my-parser.js']);

// 示例 6：解析播放列表，获取容器类型与初始化段信息
const m3u8Info = await parseM3U8('https://example.com/video.m3u8', './cache');
console.log('分片容器类型:', m3u8Info.container); // 'ts' | 'fmp4'
console.log('初始化段(EXT-X-MAP):', m3u8Info.initSegment);

// 示例 7：扩展自定义合并策略（如将 fMP4 封装为 mkv）
import { registerMerger } from '@lzwme/m3u8-dl';
registerMerger({
  name: 'fmp4-to-mkv',
  container: 'fmp4',
  priority: 40, // 优先级高于内置的 fmp4 合并器
  support: ctx => ctx.ffmpegSupport,
  async merge(ctx) {
    // ctx.files 为已下载的分片文件列表，ctx.m3u8Info.initSegment 为初始化段
    // 返回生成的文件路径，返回空字符串则由下一个合并器继续尝试
    return '';
  },
});
```

### Docker 部署

#### 使用 Docker 命令

```bash
# 拉取镜像
docker pull renxia/m3u8-dl:latest

# 运行容器
docker run --rm -it \
  -v ./data:/app/data \
  -p 6600:6600 \
  -e DS_PORT=6600 \
  -e DS_SECRET=your-secret-token \
  renxia/m3u8-dl:latest
```

> **从旧版 Docker 数据布局升级**：新版数据统一放在 `/app/data`（`cache/`、`bin/`、`log/`、`downloads/`）。若继续使用旧的三个挂载目录，请在升级前迁移：`mkdir -p data && mv cache data/cache && mv downloads data/downloads && mv log data/log`（`log` 若不存在可忽略），或保留旧路径并显式设置 `DS_CACHE_DIR=/app/cache`、`DS_SAVE_DIR=/app/downloads`、`DS_LOG_DIR=/app/log`。

#### 使用 Docker Compose

创建 `docker-compose.yml` 文件：

```yml
services:
  m3u8-dl:
    image: renxia/m3u8-dl:latest
    container_name: m3u8-dl
    volumes:
      # 所有持久化数据集中在一个目录：cache/、bin/、log/、downloads/
      - ./data:/app/data
    ports:
      - '6600:6600'
    environment:
      DS_PORT: '6600'
      # 容器内面向局域网访问，显式监听所有网卡
      DS_HOST: '0.0.0.0'
      # 统一基础目录。cache/、bin/、log/、config.json 自动派生到其下，
      # 因此无需再单独设置 DS_CACHE_DIR / DS_LOG_DIR / DS_FFMPEG_DIR
      DS_BASE_DIR: '/app/data'
      # saveDir 本身不自动跟随 DS_BASE_DIR，这里显式指向统一数据卷内
      DS_SAVE_DIR: '/app/data/downloads'
      DS_SECRET: '' # 设置访问密码。留空则任何人都能访问，生产环境务必设置
      DS_DEBUG: ''
      DS_FFMPEG_PATH: ''  # 留空则使用系统 PATH 中的 ffmpeg
      DS_LIMTE_FILE_ACCESS: '1' # 已失效：文件访问默认限制在下载/缓存目录内
    restart: unless-stopped
```

启动服务：

```bash
docker-compose up -d
```

部署成功后，浏览器访问 `http://your-server-ip:6600` 即可使用。

> **提示**：Docker 镜像已内置 `ffmpeg` 与 `yt-dlp`（含 Python 3 运行时），直播录制、字幕内嵌、yt-dlp 兜底解析等开箱即用，无需额外安装。镜像同时包含了 [AriaNg](https://github.com/mayswind/AriaNg) 静态资源，并提供多架构构建（amd64 / arm64 / arm/v6 / arm/v7）。

### Electron 桌面应用

项目支持打包为 Electron 桌面应用，提供更丰富的功能：

- 🖥️ 原生桌面体验
- 🌐 内置浏览器，支持从网页提取视频链接
- 📱 系统托盘支持
- 🔄 自动更新功能

下载已构建的应用：

- https://m3u8-player.lzw.me/download.html
- https://github.com/lzwme/m3u8-dl/releases

### 浏览器脚本安装与使用

**安装步骤：**

1. 安装浏览器扩展（任选其一）：
   - [Violentmonkey](https://violentmonkey.github.io/)（【推荐】开源替代方案）
   - [Tampermonkey](https://www.tampermonkey.net/)（支持 Chrome、Firefox、Edge、Safari 等）
   - [Greasemonkey](https://www.greasespot.net/)（仅支持 Firefox）

2. 安装脚本：
   - 打开用户脚本管理器（Violentmonkey/Tampermonkey）管理面板
   - 点击"添加新脚本"
   - 复制 `client/m3u8-capture.user.js` 文件内容
   - 粘贴到编辑器中并保存
   - 或者浏览器直接访问链接：[https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js](https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js)

3. 配置 WebUI 地址：
   - 访问任意网页，点击页面右上角的 🎬 图标打开抓取面板
   - 点击设置按钮 ⚙️
   - 输入您的 M3U8-DL WebUI 地址（如 `http://localhost:6600`）
   - 保存设置

**功能说明：**

- **自动抓取**：脚本会自动监控网页中的网络请求，当检测到 m3u8 或 mp4 视频链接时，自动添加到列表中
- **视频名称提取**：优先从页面的 `h1`、`h2` 或 `document.title` 提取视频名称
- **跳转下载**：点击"跳转下载"按钮，会自动跳转到 M3U8-DL WebUI 并填充视频链接和名称（格式：`url|name`）
- **排除规则**：在设置中可以配置排除网址规则列表，匹配的网址将不展示面板且不抓取视频链接
  - 支持普通字符串匹配（包含匹配）
  - 支持正则表达式（以 `/` 开头和结尾，如 `/example\.com/`）

**使用示例：**

1. 访问视频播放页面
2. 脚本自动抓取视频链接，显示在右下角的面板中
3. 点击"跳转下载"按钮
4. 自动跳转到 M3U8-DL 的 WebUI，视频链接和名称已自动填充
5. 在 WebUI 中点击"开始下载"即可

**排除规则配置示例：**

```
localhost:6600
127.0.0.1
/example\.com/
admin
```

> **提示**：脚本会自动排除 WebUI 地址页面，避免在 WebUI 页面中抓取。您也可以手动添加更多排除规则。

## 🛠️ 技术栈

- **后端**：Node.js + TypeScript + Express + WebSocket
- **前端**：Vue 3 + TypeScript + Vite + Pinia + TailwindCSS
- **桌面应用**：Electron
- **代码质量**：Biome (Linter & Formatter)
- **构建工具**：TypeScript Compiler

## 💻 开发指南

### 本地开发

```bash
# 克隆项目
git clone https://github.com/lzwme/m3u8-dl.git
cd m3u8-dl

# 安装依赖
pnpm install

# 开发模式（监听文件变化自动编译）
pnpm dev

# 构建项目
pnpm build

# 代码检查
pnpm lint

# 运行测试（lint + 类型检查 + 单元测试）
pnpm test

# 代码格式化
pnpm format

# 修复代码问题
pnpm fix
```

构建桌面应用：

```bash
# 进入应用目录
cd packages/m3u8dl-app

# 安装依赖
pnpm install

# 开发模式运行
pnpm dev

# 构建应用
pnpm build
```

### 项目结构

```
m3u8-dl/
├── src/              # 源代码（TypeScript）
│   ├── cli.ts        # 命令行入口
│   ├── lib/          # 核心库
│   ├── server/       # Web 服务
│   ├── video-parser/ # 视频解析器
│   └── types/        # 类型定义
├── packages/
│   ├── frontend/     # Vue 3 前端项目
│   ├── m3u8dl-app/   # Electron 桌面应用
│   └── m3u8-capture/ # 浏览器油猴脚本（TypeScript + Vite）
├── cjs/              # 编译后的 CommonJS 代码
└── client/           # 前端构建输出
    └── m3u8-capture.user.js  # 浏览器视频地址抓取器油猴脚本（由 packages/m3u8-capture 构建）
```

### 贡献代码

欢迎提交 Issue 和 Pull Request！

1. [Fork](https://github.com/lzwme/m3u8-dl/fork) 本项目
2. 创建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 开启 Pull Request

**欢迎贡献想法与代码！** 🎉

## 📚 相关资源

- [ffmpeg 下载](https://ffmpeg.org/download.html) - 视频处理工具
- [m3u8 格式说明](https://en.wikipedia.org/wiki/M3U) - M3U8 播放列表格式
- [项目更新日志](./CHANGELOG.md) - 查看版本更新历史

## 🙏 致谢

感谢以下项目的启发和参考：

- [m3u8-multi-thread-downloader](https://github.com/sahadev/m3u8Downloader)
- [m3u8Utils](https://github.com/liupishui/m3u8Utils)

## License

`@lzwme/m3u8-dl` is released under the MIT license.

该插件由[志文工作室](https://lzw.me)开发和维护。

[stars-badge]: https://img.shields.io/github/stars/lzwme/m3u8-dl.svg
[stars-url]: https://github.com/lzwme/m3u8-dl/stargazers
[forks-badge]: https://img.shields.io/github/forks/lzwme/m3u8-dl.svg
[forks-url]: https://github.com/lzwme/m3u8-dl/network
[issues-badge]: https://img.shields.io/github/issues/lzwme/m3u8-dl.svg
[issues-url]: https://github.com/lzwme/m3u8-dl/issues
[npm-badge]: https://img.shields.io/npm/v/@lzwme/m3u8-dl.svg?style=flat-square
[npm-url]: https://npmjs.com/package/@lzwme/m3u8-dl
[node-badge]: https://img.shields.io/badge/node.js-%5E22.13%20%7C%7C%20%3E%3D24-green.svg?style=flat-square
[node-url]: https://nodejs.org/download/
[download-badge]: https://img.shields.io/npm/dm/@lzwme/m3u8-dl.svg?style=flat-square
[download-url]: https://npmjs.com/package/@lzwme/m3u8-dl
[bundlephobia-url]: https://bundlephobia.com/result?p=@lzwme/m3u8-dl@latest
[bundlephobia-badge]: https://badgen.net/bundlephobia/minzip/@lzwme/m3u8-dl@latest
