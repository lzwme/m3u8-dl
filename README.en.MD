<div align="center">
  <h1>m3u8-dl</h1>
  <a href="#-quick-start">Quick Start</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="#-features">Features</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="#-docker">Docker</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://github.com/lzwme/m3u8-dl/releases">Download</a>
  <span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
  <a href="https://m3u8-downloader.lzw.me/portal">Website</a>
  <br>

<a href="README.MD">中文简体</a>
<span>&nbsp;&nbsp;•&nbsp;&nbsp;</span>
<a href="README.en.MD">English</a>
<br>

[![NPM version][npm-badge]][npm-url]
[![npm download][download-badge]][download-url]
[![build status](https://github.com/lzwme/m3u8-dl/actions/workflows/node-ci.yml/badge.svg)](https://github.com/lzwme/m3u8-dl/actions/workflows/node-ci.yml)
[![GitHub stars][stars-badge]][stars-url]
[![license MIT](https://img.shields.io/github/license/lzwme/m3u8-dl)]
<br />
</div>

An open-source m3u8/HLS downloader. **Give it a link, it does the rest** — detect the best quality, decrypt, merge, and play while it downloads.

One core, five ways to use it: CLI, web UI, desktop app, Docker, and a Node.js API.

---

## ✨ Highlights

### 📥 One link, fully automatic

Paste an m3u8 URL or a video page. No packet capture, no players, no parameter research.

```bash
m3u8dl "https://example.com/video.m3u8"
```

- Multi-threaded, with adjustable concurrency
- AES-128 decryption out of the box
- Resume: retries only fetch the missing segments
- fMP4 (m4s) and MPEG-TS auto-detected and merged to mp4
- Quality, alternate audio tracks and subtitles; subtitles can be embedded

### ⚡ Play while downloading

Start watching at 5% — no need to wait for the full file. A local playlist is built from already-downloaded segments.

### 🎬 Site videos, not just raw m3u8

Douyin, Weibo, Pipixia and Bilibili are parsed natively. Bilibili supports multi-part videos, favorites, watch-later and user-space uploads.

```bash
m3u8dl "https://www.bilibili.com/video/BV1x411c7mD" --type parser
```

Unknown sites fall back to [yt-dlp](https://github.com/yt-dlp/yt-dlp) — see the [supported sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md).

### 🖥️ Web management UI

Manage downloads in the browser: live progress, pause/resume, bulk actions, subscription auto-updates, aggregator search, and completion notifications.

![WebUI](examples/img/m3u8dl-webui-new.jpg)

### 🎯 One-click browser sniffing

A userscript intercepts m3u8/mp4 requests on any page and sends them straight to the web UI.

### ⏺️ Live recording

Record HLS live streams continuously. Pausing keeps what has been recorded.

### 📦 Docker in one command

```bash
docker run -d --name m3u8dl -p 6600:6600 -v /path/to/data:/app/data renxia/m3u8-dl:latest
```

Then open `http://your-server-ip:6600` from any device on the LAN. The image bundles ffmpeg and yt-dlp.

## 📷 Screenshots

<p align="center">
  <img src="examples/img/m3u8dl-webui-new.jpg" width="49%" alt="Web UI" />
  <img src="examples/img/m3u8dl-video-play.jpg" width="49%" alt="Play while downloading" />
  <img src="examples/img/m3u8dl-web-browser.jpg" width="49%" alt="Source sniffing" />
  <img src="examples/img/m3u8dl-search-demo.png" width="49%" alt="Aggregator search" />
</p>

## 📥 Quick Start

### Option 1: CLI (recommended)

```bash
npm i -g @lzwme/m3u8-dl
m3u8dl "https://example.com/video.m3u8"
```

Or run without installing:

```bash
npx @lzwme/m3u8-dl "https://example.com/video.m3u8"
```

### Option 2: Web UI

```bash
npx @lzwme/m3u8-dl server
```

Open `http://localhost:6600`.

### Option 3: Desktop app

Installers for Windows / macOS / Linux: [GitHub Releases](https://github.com/lzwme/m3u8-dl/releases) · [Website](https://m3u8-player.lzw.me/download.html)

The desktop app ships a built-in browser that extracts video URLs automatically — no CLI required.

### Option 4: Docker

```bash
docker run -d --name m3u8dl \
  -p 6600:6600 \
  -v /path/to/data:/app/data \
  -e DS_SECRET=your-password \
  renxia/m3u8-dl:latest
```

See [Docker](#-docker) for full configuration.

## 🧩 Features

### Downloading

| Capability | Details |
| --- | --- |
| Multi-threaded | CPU count × 2 by default, adjustable |
| Resume | Existing segments are skipped; retries fetch only what is missing |
| AES-128 | Encrypted segments detected and decrypted automatically |
| fMP4 / MPEG-TS | Container type auto-detected, with a matching merge strategy |
| EXT-X-MAP | Initialization segment auto-downloaded |
| EXT-X-BYTERANGE | Byte-range addressing without re-downloading the whole file |
| Play while downloading | Local playlist built from downloaded segments |
| Live recording | Continuous recording to fragmented MP4; pause keeps the recording |
| Quality / audio / subtitles | HLS track selection, subtitles embeddable |
| Rate limiting | Per-task average speed cap, e.g. `500K`, `2M` |
| Failure tolerance | Optional failure ratio producing `.partial` for later resume |
| Download backends | Built-in downloader or aria2 RPC |
| Segment filtering | Skip intro/outro or arbitrary time ranges |
| Media library | Series naming templates with auto-incrementing episode numbers, optional Kodi NFO |

### Parsing

- Native Douyin, Weibo, Pipixia and Bilibili support with watermark-free URLs
- Bilibili DASH video/audio merged automatically; 1080p without login, higher with a cookie
- Bilibili bulk downloads: multi-part, favorites, watch-later, user-space uploads
- Expired direct links refresh automatically
- yt-dlp fallback for unknown sites: covers 1000+ sites via its support list (YouTube, Twitter/X, Instagram, Reddit, …)
- yt-dlp can be installed on demand from Settings, with SHA-256 verification and mirror acceleration
- External parser plugins

### Web UI

- Live progress over WebSocket
- Pause / resume / delete, bulk actions and queue clearing
- Search, filtering and completed-task management
- Subscription auto-updates for playlist pages
- Aggregator search with episode bulk download
- Notifications: Webhook, Bark, Telegram, Feishu, WeCom
- Disk/cache usage and retention-based cleanup
- Built-in player with resume
- PWA and mobile access
- Light/dark theme, Chinese/English

## 🔧 CLI Usage

### Basic

```bash
m3u8dl "https://example.com/video.m3u8" --filename "my video" --save-dir "./downloads"
m3u8dl "https://example.com/video.m3u8" --thread-num 8 --max-speed 2M
m3u8dl "https://example.com/video.m3u8" --play
m3u8dl "https://example.com/video.m3u8" --ignore-segments "0-30,END-60"
```

### Quality, audio and subtitles

```bash
m3u8dl "https://example.com/master.m3u8" --quality 1080
m3u8dl "https://example.com/master.m3u8" --audio-track zh
m3u8dl "https://example.com/master.m3u8" --subtitle default --embed-subtitle
```

### Batch and series

```bash
m3u8dl "Ep1|https://example.com/ep1.m3u8" "Ep2|https://example.com/ep2.m3u8" --series "Show Name"

# Or a text file, one entry per line, separated by $
m3u8dl episodes.txt --series "Show Name"
```

### Live recording

```bash
m3u8dl "https://example.com/live.m3u8" --live --live-duration 3600
```

### Plain files and aria2

```bash
m3u8dl "https://example.com/video.mp4" --type file
m3u8dl "https://example.com/video.mp4" --type file --download-backend aria2 --aria2-secret your-secret
```

Full option list:

```bash
m3u8dl --help
```

## 🎯 Browser Sniffing Script

The userscript intercepts m3u8/mp4 requests on a page, lists them in a corner panel, and sends the selected one to the web UI.

**Install**

1. Install a userscript manager: [Violentmonkey](https://violentmonkey.github.io/) (recommended) or [Tampermonkey](https://www.tampermonkey.net/)
2. Install from [m3u8-capture.user.js](https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js)
3. Open any page, click ⚙️ on the panel, and set your WebUI address (e.g. `http://localhost:6600`)

The script excludes the WebUI address itself by default; add exclusion rules or regexes as needed.

## 🔌 Node.js API

```ts
import { m3u8Download, m3u8BatchDownload, VideoParser, getM3u8Urls } from '@lzwme/m3u8-dl';

// Single download
const result = await m3u8Download('https://example.com/video.m3u8', {
  filename: 'my video',
  saveDir: './downloads',
  threadNum: 8,
});

// Batch download
await m3u8BatchDownload(
  ['Ep1$https://example.com/ep1.m3u8', 'Ep2$https://example.com/ep2.m3u8'],
  { filename: 'Show Name' }
);

// Parse a share URL (parse is a static method)
const info = await VideoParser.parse('https://v.douyin.com/xxxxx/');
console.log(info.data?.title, info.data?.url);

// Extract m3u8 from a playback page
const urls = await getM3u8Urls({ url: 'https://example.com/play/12345', deep: 2 });
```

## 🐳 Docker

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
      DS_HOST: '0.0.0.0'       # LAN access
      DS_BASE_DIR: '/app/data' # data root
      DS_SAVE_DIR: '/app/data/downloads'
      DS_SECRET: ''            # always set this in production
    restart: unless-stopped
```

Bundles ffmpeg, yt-dlp and AriaNg. Multi-arch: amd64 / arm64.

> **Upgrading from the old layout**: data now lives under `/app/data` (`cache/`, `bin/`, `log/`, `downloads/`).
> Migrate first: `mkdir -p data && mv cache data/cache && mv downloads data/downloads && mv log data/log`.

## ⚙️ Configuration

Most options are editable in the web UI. Environment variables matter for Docker and first launch:

| Variable | Default | Description |
| --- | --- | --- |
| `DS_PORT` | `6600` | Port |
| `DS_HOST` | `127.0.0.1` | Listen address. Use `0.0.0.0` for LAN |
| `DS_SECRET` | empty | Access password. Empty means no auth |
| `DS_BASE_DIR` | `~/.m3u8-dl` | Data root; derives `cache/`, `bin/`, `log/` |
| `DS_SAVE_DIR` | `./downloads` | Where finished files go |
| `DS_FFMPEG_PATH` | empty | ffmpeg path |
| `DS_YTDLP_PATH` | empty | yt-dlp path |

Directory and listening variables (`DS_CACHE_DIR`, `DS_LOG_DIR`, `DS_FFMPEG_DIR`, `DS_CONFIG_PATH`, `DS_LOG_RETENTION_DAYS`, …) are derived in `src/lib/base-dir.ts` and `DLServer.options`.

## 🧑‍💻 Development

```bash
git clone https://github.com/lzwme/m3u8-dl.git
cd m3u8-dl
pnpm install
pnpm dev        # SDK compile + server + frontend
```

```bash
pnpm build      # full build
pnpm test       # lint + typecheck + unit tests
pnpm lint:all   # root + frontend + userscript
```

## 🛠️ Tech Stack

[![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vue](https://img.shields.io/badge/Vue-4FC08D?logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Electron](https://img.shields.io/badge/Electron-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![WebSocket](https://img.shields.io/badge/WebSocket-010101?logo=websocket)](https://developer.mozilla.org/docs/Web/API/WebSocket)

## 🙏 Credits

Built on these excellent open-source projects:

**External tools** (optional, used on demand)

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) — fallback for unknown sites and failed parsers
- [aria2](https://aria2.github.io/) — optional download backend for direct links
- [ffmpeg](https://ffmpeg.org/) — segment merging, DASH muxing, live recording, subtitle embedding

**Core dependencies**

- [m3u8-parser](https://github.com/videojs/m3u8-parser) — HLS playlist parsing
- [hls.js](https://github.com/video-dev/hls.js) / [ArtPlayer](https://github.com/zhw2590582/ArtPlayer) — HLS playback in the browser (loaded from CDN on the player page)
- [express](https://expressjs.com/) / [ws](https://github.com/websockets/ws) — web server and live updates
- [Vue](https://vuejs.org/) / [Vite](https://vitejs.dev/) / [Pinia](https://pinia.vuejs.org/) — web UI
- [Electron](https://www.electronjs.org/) — desktop app
- [@lzwme/fe-utils](https://github.com/lzwme/fe-utils) — shared utilities

**Inspiration**

- [m3u8-multi-thread-downloader](https://github.com/sahadev/m3u8Downloader)
- [m3u8Utils](https://github.com/liupishui/m3u8Utils)

## ⚖️ Disclaimer

> This project is provided for learning and technical research only.

1. All code and features are offered as a reference implementation of streaming protocols. You are responsible for complying with the laws of your jurisdiction.
2. Downloaded content remains the property of its original owners. Delete it within 24 hours of download, or obtain permission from the rights holder.
3. The developers are not liable for any use of this project, including downloading copyrighted material or any impact on third-party platforms.
4. Do not use this project for large-scale scraping, disrupting platform services, or infringing anyone's lawful rights.
5. Using this project means you have read and accepted this disclaimer. If you do not agree, stop using it and delete it immediately.

## 📄 Changelog

Release notes and breaking changes: [CHANGELOG.md](./CHANGELOG.md).

## License

MIT © [LZW Studio](https://lzw.me)

[stars-badge]: https://img.shields.io/github/stars/lzwme/m3u8-dl.svg
[stars-url]: https://github.com/lzwme/m3u8-dl/stargazers
[npm-badge]: https://img.shields.io/npm/v/@lzwme/m3u8-dl.svg?style=flat-square
[npm-url]: https://npmjs.com/package/@lzwme/m3u8-dl
[download-badge]: https://img.shields.io/npm/dm/@lzwme/m3u8-dl.svg?style=flat-square
[download-url]: https://npmjs.com/package/@lzwme/m3u8-dl
