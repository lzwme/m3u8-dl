<div align="center">
  <h1>m3u8-dl</h1>
  <a href="#-快速开始">快速开始</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="#-全部功能">功能</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="#-docker-部署">Docker</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/lzwme/m3u8-dl/releases">下载</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://m3u8-downloader.lzw.me/portal">官网</a>
  <br>

<a href="README.en.MD">English</a>
<span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
<a href="README.MD">中文简体</a>
<br>

[![NPM version][npm-badge]][npm-url]
[![npm download][download-badge]][download-url]
[![build status](https://github.com/lzwme/m3u8-dl/actions/workflows/node-ci.yml/badge.svg)](https://github.com/lzwme/m3u8-dl/actions/workflows/node-ci.yml)
[![GitHub stars][stars-badge]][stars-url]
[![license MIT](https://img.shields.io/github/license/lzwme/m3u8-dl)]
<br />
</div>

开源的 m3u8/HLS 与全网视频下载器。**给一个链接，剩下的交给我们** —— 自动清晰度识别、**广告识别**、AES 解密、断点续传、自动合并，视频嗅探、**采集站搜索**、**边下边播**；内置抖音、B 站等平台解析，基于 yt-dlp 兜底覆盖数千家网站。

支持命令行、Web 界面、桌面客户端、Docker 与 Node.js API，一套核心五种用法；WebUI 还自带影视搜索选片、批量下载与订阅追更。

---

## ✨ 主打功能

### 📥 一个链接，自动完成

粘贴 m3u8 或视频页地址即可下载，不用先抓包、不用装播放器、不用研究参数。

```bash
m3u8dl "https://example.com/video.m3u8"
```

- 多线程下载，速度可调
- AES-128 自动解密
- 断点续传：失败重试只补缺失分片
- fMP4（m4s）与 MPEG-TS 自动识别，自动合并成 mp4
- 清晰度、外挂音轨、字幕可选，字幕可直接内嵌

![新建下载与批量链接识别](examples/img/m3u8dl-new-download.webp)

### ⚡ 边下边播

下载百分比还很低的时候就能看，不必等全部下完。本地拼接播放列表，浏览器直接播放。

![边下边播](examples/img/m3u8dl-video-play.jpg)

### 🎬 站内外视频都能下

内置抖音、微博、皮皮虾、B 站解析；B 站支持多 P、收藏夹、稍后再看与 UP 主空间投稿列表。

```bash
m3u8dl "https://www.bilibili.com/video/BV1x411c7mD" --type parser
```

未知平台自动回落 [yt-dlp](https://github.com/yt-dlp/yt-dlp)，覆盖站点列表见 [supportedsites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md)。

### 🖥️ Web 管理界面

浏览器里管理下载：实时进度、暂停恢复、批量操作、播放页订阅追更、采集站聚合搜索、完成通知。

![WebUI 下载管理](examples/img/m3u8dl-preview.webp)

### 🔍 影视搜索与选片

WebUI 内置采集站影视搜索：聚合搜索与单源分类浏览、海报/列表双视图，按剧集勾选即可批量下载。

- 支持苹果 CMS JSON / XML 采集接口，输入域名自动探测接口路径；可从远程配置一键导入站点
- 详情自动识别多条线路，默认选中 `.m3u8` 直链；云播放页以内嵌 iframe 预览
- 支持关键字搜索、分类筛选、排序与自定义显示字段，列表与详情分别缓存 1 分钟 / 1 小时，二次点击秒开
- 勾选剧集时携带片名、年份、封面与简介归集媒体库，配合订阅追更自动监测更新

<p align="center">
  <img src="examples/img/m3u8dl-video-search.webp" width="49%" alt="影视搜索结果" />
  <img src="examples/img/m3u8dl-video-search-view.webp" width="49%" alt="影视搜索海报浏览" />
</p>

### 🎯 浏览器一键嗅探

油猴脚本自动拦截页面里的 m3u8/mp4，一键发到 WebUI。

![媒体链接抓取](examples/img/m3u8dl-media-capture.webp)

### ⏺️ 直播录制

HLS 直播可持续录制，暂停即保存已录制内容。

### 📦 Docker 一键部署

```bash
docker run -d --name m3u8dl -p 6600:6600 -v /path/to/data:/app/data renxia/m3u8-dl:latest
```

局域网内任意设备打开 `http://服务器IP:6600` 即可使用。镜像内置 ffmpeg 与 yt-dlp，开箱即用。

## 📷 更多界面预览

<p align="center">
  <img src="examples/img/m3u8dl-web-browser.jpg" width="42%" alt="网页提取" />
  <img src="examples/img/m3u8dl-search-demo.png" width="42%" alt="命令行采集站搜索" />
</p>

## 📥 快速开始

### 方式一：命令行（推荐）

```bash
npm i -g @lzwme/m3u8-dl
m3u8dl "https://example.com/video.m3u8"
```

也可以不安装直接跑：

```bash
npx @lzwme/m3u8-dl "https://example.com/video.m3u8"
```

### 方式二：Web 界面

```bash
npx @lzwme/m3u8-dl server
```

浏览器打开 `http://localhost:6600`。

### 方式三：桌面客户端

Windows / macOS / Linux 安装包：[GitHub Releases](https://github.com/lzwme/m3u8-dl/releases) · [官网下载](https://m3u8-player.lzw.me/download.html)

桌面版内置浏览器，打开网页即可自动提取视频地址，适合不熟悉命令行的用户。

### 方式四：Docker

```bash
docker run -d --name m3u8dl \
  -p 6600:6600 \
  -v /path/to/data:/app/data \
  -e DS_SECRET=your-password \
  renxia/m3u8-dl:latest
```

> 完整配置见 [Docker 部署](#-docker-部署)。

### 方式五：AI 智能体（Skill）

仓库内置 Agent Skill [`m3u8-media-downloader`](skills/m3u8-media-downloader/SKILL.md)（随 npm 包发布），支持 Skills 约定的 AI 智能体（Claude Code、Codex、OpenClaw 等）装上后即可用自然语言驱动下载、解析与搜索。

用 [skills](https://skills.sh) CLI 安装：

```bash
npx skills add https://github.com/lzwme/m3u8-dl --skill m3u8-media-downloader
```

也可以不安装，直接让智能体使用该 Skill：

```bash
npx skills use "https://github.com/lzwme/m3u8-dl" --skill "m3u8-media-downloader"
```

安装后直接用自然语言下达任务即可，例如：

> 使用 m3u8-media-downloader 下载这个视频：https://example.com/video.m3u8
>
> 用 m3u8-media-downloader 解析该视频信息并下载最高画质：https://www.bilibili.com/video/BV1x411c7mD

Skill 会以固定版本调用 `m3u8dl`（缺失时按 Skill 内置方式安装），并自动处理下载、直播录制、平台解析与影视搜索。

## 🧩 全部功能

### 下载

| 能力 | 说明 |
| --- | --- |
| 多线程下载 | 默认按 CPU 核数 × 2 并发，可手动调整 |
| 断点续传 | 已落盘分片跳过，重试只补缺失部分 |
| AES-128 解密 | 自动识别并解密加密分片 |
| fMP4 / MPEG-TS | 自动识别容器类型，选择对应合并策略 |
| EXT-X-MAP | 自动下载初始化段，解决 m4s 无法解码的问题 |
| EXT-X-BYTERANGE | 字节区间寻址，避免重复下载整个文件 |
| 边下边播 | 用已落盘分片拼接本地播放列表 |
| 直播录制 | 持续录制为 fragmented MP4，暂停即保存 |
| 清晰度 / 音轨 / 字幕 | HLS 多轨道选择，字幕可内嵌 |
| 限速 | 按任务设置平均速度上限，如 `500K`、`2M` |
| 失败容忍 | 允许一定失败比例并产出 `.partial`，便于续传补片 |
| 多下载后端 | 内置下载器 / aria2 RPC 可切换 |
| 片段过滤 | 跳过片头片尾等指定时间段 |
| 媒体库归集 | 剧集命名模板，集号自动递增，可生成 Kodi NFO |

### 平台解析

- 抖音、微博、皮皮虾、B 站内置解析，自动提取无水印地址
- B 站 DASH 音视频双流自动合并，未登录最高 1080P，带 Cookie 可获取更高画质
- B 站列表批量下载：多 P、收藏夹、稍后再看、UP 主空间投稿列表
- 直链过期自动回源刷新
- 未知平台 yt-dlp 兜底：借助其支持列表覆盖数千个站点（YouTube、Twitter/X、Instagram、Reddit 等）
- yt-dlp 可在设置页按需下载安装，支持 SHA-256 完整性校验与镜像加速
- 外部解析器插件机制

### WebUI

- WebSocket 实时进度
- 任务暂停 / 恢复 / 删除，批量操作与清空队列
- 搜索与筛选、已完成管理
- 播放页订阅追更
- 采集站聚合搜索、分类浏览与选集下载（JSON/XML 自动探测、远程配置导入、海报/列表视图）
- 下载通知：Webhook、Bark、Telegram、飞书、企业微信
- 磁盘与缓存用量统计、过期缓存清理
- 内置播放器与断点续播
- PWA 与移动端访问
- 亮暗主题、中英文切换

## 🔧 命令行用法

### 基础下载

```bash
# 指定文件名和保存目录
m3u8dl "https://example.com/video.m3u8" --filename "我的视频" --save-dir "./downloads"

# 多线程 + 限速
m3u8dl "https://example.com/video.m3u8" --thread-num 8 --max-speed 2M

# 边下边播
m3u8dl "https://example.com/video.m3u8" --play

# 跳过片头片尾
m3u8dl "https://example.com/video.m3u8" --ignore-segments "0-30,END-60"
```

### 清晰度、音轨与字幕

```bash
m3u8dl "https://example.com/master.m3u8" --quality 1080
m3u8dl "https://example.com/master.m3u8" --audio-track zh
m3u8dl "https://example.com/master.m3u8" --subtitle default --embed-subtitle
```

### 批量与剧集

```bash
# 命令行直接批量下载，用 | 分隔文件名与地址
m3u8dl "第1集|https://example.com/ep1.m3u8" "第2集|https://example.com/ep2.m3u8" --series "剧集名称"

# 或用文本文件（每行一条，$ 分隔）
m3u8dl 剧集列表.txt --series "剧集名称"
```

### 直播录制

```bash
m3u8dl "https://example.com/live.m3u8" --live --live-duration 3600
```

### 普通文件与 aria2

```bash
m3u8dl "https://example.com/video.mp4" --type file

m3u8dl "https://example.com/video.mp4" --type file \
  --download-backend aria2 --aria2-secret your-secret
```

### 站点账号（登录态）

登录态保存在账号库（`~/.m3u8-dl/cache/accounts.json`，权限 0600），任务只引用账号，Cookie 不会随接口下发，也不会发给媒体 CDN。

```bash
# 粘贴 Cookie 文本（支持 `Cookie: a=1; b=2` 或 Netscape cookies.txt）
m3u8dl account add --site bilibili --cookie "SESSDATA=xxx; bili_jct=yyy"

# 从本机浏览器读取（借助 yt-dlp，需本机已登录）
m3u8dl account add --site bilibili --from-browser chrome

m3u8dl account list     # 只输出账号信息，不含 Cookie 值
m3u8dl account check --id <账号id>
m3u8dl account remove --id <账号id>

# 默认账号：任务未显式指定账号时使用；每个站点最多一个，未设置时取最近更新的账号
m3u8dl account default --id <账号id>
m3u8dl account default --id <账号id> --off   # 取消默认
m3u8dl account default                       # 查看各站点默认账号

# 下载时指定账号；不指定则按域名匹配站点的默认账号
m3u8dl "https://www.bilibili.com/video/BVxxx" --account bilibili
```

WebUI「配置 → 站点账号」支持粘贴 Cookie、B 站扫码登录，桌面端还可从内置浏览器会话一键导入；浏览器用户脚本（面板 🔐 按钮或扩展菜单）也能把当前站点登录态导入账号库。

查看完整选项：

```bash
m3u8dl --help
```

## 🎯 浏览器嗅探脚本

油猴脚本会拦截页面里的 m3u8/mp4 请求，显示在右下角面板，点「跳转下载」即可带入 WebUI。

**安装**

1. 安装脚本管理器：[Violentmonkey](https://violentmonkey.github.io/)（推荐）或 [Tampermonkey](https://www.tampermonkey.net/)
2. 访问 [m3u8-capture.user.js](https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js) 安装
3. 打开任意网页，点面板右上角 ⚙️，填入 WebUI 地址（如 `http://localhost:6600`）

脚本会默认排除 WebUI 地址本身，避免自我抓取；可再配置排除规则与正则。

## 🔌 Node.js API

```ts
import { m3u8Download, m3u8BatchDownload, VideoParser, getM3u8Urls } from '@lzwme/m3u8-dl';

// 单文件下载
const result = await m3u8Download('https://example.com/video.m3u8', {
  filename: '我的视频',
  saveDir: './downloads',
  threadNum: 8,
});

// 批量下载
await m3u8BatchDownload(
  ['第1集$https://example.com/ep1.m3u8', '第2集$https://example.com/ep2.m3u8'],
  { filename: '剧集名称' }
);

// 解析平台分享链接（parse 是静态方法）
const info = await VideoParser.parse('https://v.douyin.com/xxxxx/');
console.log(info.data?.title, info.data?.url);

// 从播放页提取 m3u8
const urls = await getM3u8Urls({ url: 'https://example.com/play/12345', deep: 2 });
```

更多选项见 `m3u8dl --help` 或运行 `npx @lzwme/m3u8-dl --help`。

## 🐳 Docker 部署

### docker run

```bash
docker run -d --name m3u8dl \
  -p 6600:6600 \
  -v ./data:/app/data \
  -e DS_SECRET=your-password \
  renxia/m3u8-dl:latest
```

### docker compose

```yml
services:
  m3u8-dl:
    image: renxia/m3u8-dl:latest
    volumes:
      - ./data:/app/data
    ports:
      - '6600:6600'
    environment:
      DS_HOST: '0.0.0.0'       # 局域网访问
      DS_BASE_DIR: '/app/data' # 数据根目录
      DS_SAVE_DIR: '/app/data/downloads'
      DS_SECRET: ''            # 生产环境务必设置
    restart: unless-stopped
```

镜像内置 ffmpeg、yt-dlp 与 AriaNg，支持 amd64 / arm64。

> **从旧版数据布局升级**：数据统一到 `/app/data`（`cache/`、`bin/`、`log/`、`downloads/`）。
> 旧版需先迁移：`mkdir -p data && mv cache data/cache && mv downloads data/downloads && mv log data/log`。

## ⚙️ 配置

多数参数可在 WebUI 设置页直接修改；环境变量主要用于 Docker 与首次启动：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DS_PORT` | `6600` | 服务端口 |
| `DS_HOST` | `127.0.0.1` | 监听地址。局域网访问设 `0.0.0.0` |
| `DS_SECRET` | 空 | 访问密码。留空则不鉴权 |
| `DS_BASE_DIR` | `~/.m3u8-dl` | 数据根目录，派生 `cache/`、`bin/`、`log/` |
| `DS_SAVE_DIR` | `./downloads` | 下载成品目录 |
| `DS_FFMPEG_PATH` | 空 | ffmpeg 路径 |
| `DS_YTDLP_PATH` | 空 | yt-dlp 路径 |

目录与监听相关的完整变量（`DS_CACHE_DIR`、`DS_LOG_DIR`、`DS_FFMPEG_DIR`、`DS_CONFIG_PATH`、`DS_LOG_RETENTION_DAYS` 等）在代码 `src/lib/base-dir.ts` 与 `DLServer.options` 中派生。

## 🧑‍💻 从源码开发

```bash
git clone https://github.com/lzwme/m3u8-dl.git
cd m3u8-dl
pnpm install
pnpm dev        # 同时启动 SDK 编译、服务与前端
```

```bash
pnpm build      # 全量构建
pnpm test       # lint + 类型检查 + 单元测试
pnpm lint:all   # 根包 + 前端 + 油猴脚本
```

## 🛠️ 技术栈

[![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vue](https://img.shields.io/badge/Vue-4FC08D?logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Electron](https://img.shields.io/badge/Electron-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![WebSocket](https://img.shields.io/badge/WebSocket-010101?logo=websocket)](https://developer.mozilla.org/docs/Web/API/WebSocket)

## 🙏 鸣谢

本项目基于以下优秀开源项目构建：

**外部工具**（非必需，按需使用）

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) —— 未知平台与解析失败时的兜底
- [aria2](https://aria2.github.io/) —— 可选的直链下载后端
- [ffmpeg](https://ffmpeg.org/) —— 分片合并、DASH 双流封装、直播录制、字幕内嵌

**核心依赖**

- [m3u8-parser](https://github.com/videojs/m3u8-parser) —— HLS 播放列表解析
- [hls.js](https://github.com/video-dev/hls.js) / [ArtPlayer](https://github.com/zhw2590582/ArtPlayer) —— 浏览器内播放 HLS（播放页经 CDN 引入）
- [express](https://expressjs.com/) / [ws](https://github.com/websockets/ws) —— Web 服务与实时推送
- [Vue](https://vuejs.org/) / [Vite](https://vitejs.dev/) / [Pinia](https://pinia.vuejs.org/) —— WebUI
- [Electron](https://www.electronjs.org/) —— 桌面客户端
- [@lzwme/fe-utils](https://github.com/lzwme/fe-utils) —— 通用工具集

**启发与参考**

- [m3u8-multi-thread-downloader](https://github.com/sahadev/m3u8Downloader)
- [m3u8Utils](https://github.com/liupishui/m3u8Utils)

## ⚖️ 免责声明

> 本项目仅供学习与技术研究使用。

1. 项目提供的所有代码与功能仅作为流媒体技术的实现参考，使用者需自行遵守所在地区的法律法规。
2. 下载内容的版权归原始内容所有者所有。请在下载后 24 小时内删除，或取得版权方授权。
3. 开发者不对使用者的任何行为承担责任，包括但不限于下载受版权保护的内容、对第三方平台造成的影响。
4. 禁止将本项目用于大规模抓取、破坏平台服务，或任何侵犯他人合法权益的行为。
5. 使用本项目即表示您已阅读并同意本声明；如不同意，请立即停止使用并删除本项目。

## 📄 更新日志

版本变更与破坏性更新见 [CHANGELOG.md](./CHANGELOG.md)。

## License

MIT © [志文工作室](https://lzw.me)

[stars-badge]: https://img.shields.io/github/stars/lzwme/m3u8-dl.svg
[stars-url]: https://github.com/lzwme/m3u8-dl/stargazers
[npm-badge]: https://img.shields.io/npm/v/@lzwme/m3u8-dl.svg?style=flat-square
[npm-url]: https://npmjs.com/package/@lzwme/m3u8-dl
[download-badge]: https://img.shields.io/npm/dm/@lzwme/m3u8-dl.svg?style=flat-square
[download-url]: https://npmjs.com/package/@lzwme/m3u8-dl
